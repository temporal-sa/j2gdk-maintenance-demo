import type { Client } from '@temporalio/client';
import type { TestWorkflowEnvironment } from '@temporalio/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  createTimeSkippingTestEnvironment,
  makeTestTaskQueue,
  runWithTestWorker,
} from '../../testing/temporal.js';
import { resetStatusEngineDemoState, statusEngineActivities } from './activities.js';
import {
  domainEventSignal,
  lifecycleStatusQuery,
  perEntityLifecycleWorkflow,
  policyDrivenOrchestrationWorkflow,
  versionMigrationWorkflow,
} from './workflow.js';
import { type DomainEventSignal, type LifecycleWorkflowStatus } from './schemas.js';

// Workflow tests are intentionally scenario-shaped. They read like operator stories and prove the
// status-engine workflow behaves correctly under signals, queries, continue-as-new, child
// workflows, and compensation.
function buildEvent(
  overrides: Partial<DomainEventSignal> &
    Pick<DomainEventSignal, 'entityId' | 'entityType' | 'eventType' | 'idempotencyKey'>
): DomainEventSignal {
  return {
    payload: {},
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

async function waitForLifecycleStatus(
  testEnv: TestWorkflowEnvironment,
  client: Client,
  workflowId: string,
  predicate: (status: LifecycleWorkflowStatus) => boolean
): Promise<LifecycleWorkflowStatus> {
  // Query by workflow ID instead of run ID so this helper keeps working across continue-as-new.
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const status = await client.workflow.getHandle(workflowId).query(lifecycleStatusQuery);

      if (predicate(status)) {
        return status;
      }
    } catch {
      // Continue-as-new briefly swaps runs; querying by workflow ID is still the right pattern.
    }

    await testEnv.sleep(1);
  }

  throw new Error(`Timed out while waiting for lifecycle workflow ${workflowId}.`);
}

async function signalLifecycleEvent(
  client: Client,
  workflowId: string,
  event: DomainEventSignal
): Promise<void> {
  await client.workflow.getHandle(workflowId).signal(domainEventSignal, event);
}

describe('status-engine workflows', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await createTimeSkippingTestEnvironment();
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.teardown();
    }
  });

  beforeEach(() => {
    resetStatusEngineDemoState();
  });

  it('completes the lifecycle happy path and returns a durable summary', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-happy-path');
    const workflowId = 'status-engine-happy-path-test';

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        await client.workflow.start(perEntityLifecycleWorkflow, {
          args: [
            {
              entityId: 'wo-happy-1',
              entityType: 'work-order',
              policyId: 'work-order',
              policyVersion: 'v1',
              initialState: 'requested',
              continueAsNewAfterSignals: 10,
            },
          ],
          workflowId,
          taskQueue,
        });

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-happy-1',
            entityType: 'work-order',
            eventType: 'triage.completed',
            idempotencyKey: 'triage-happy-1',
            payload: { inventoryAvailable: true },
          })
        );
        await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) => status.currentState === 'ready-for-dispatch'
        );

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-happy-1',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-happy-1',
            payload: {
              assigneeId: 'tech-1',
              inventoryReserved: true,
            },
          })
        );
        await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) => status.currentState === 'in-progress'
        );

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-happy-1',
            entityType: 'work-order',
            eventType: 'work.completed',
            idempotencyKey: 'completed-happy-1',
            payload: { qualityCheckPassed: true },
          })
        );

        return client.workflow.getHandle(workflowId).result();
      },
    });

    expect(result).toMatchObject({
      currentState: 'completed',
      processedSignalsTotal: 3,
      duplicateSignalsTotal: 0,
      terminal: true,
    });
    expect(result.recentTransitions.map((entry: { newState: string }) => entry.newState)).toEqual([
      'ready-for-dispatch',
      'in-progress',
      'completed',
    ]);
  });

  it('deduplicates repeated signals without double-applying the transition', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-duplicate');
    const workflowId = 'status-engine-duplicate-test';

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        await client.workflow.start(perEntityLifecycleWorkflow, {
          args: [
            {
              entityId: 'wo-duplicate-1',
              entityType: 'work-order',
              policyId: 'work-order',
              policyVersion: 'v1',
              initialState: 'requested',
              continueAsNewAfterSignals: 10,
            },
          ],
          workflowId,
          taskQueue,
        });

        const duplicateEvent = buildEvent({
          entityId: 'wo-duplicate-1',
          entityType: 'work-order',
          eventType: 'triage.completed',
          idempotencyKey: 'triage-duplicate-1',
          payload: { inventoryAvailable: true },
        });

        await signalLifecycleEvent(client, workflowId, duplicateEvent);
        await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) => status.currentState === 'ready-for-dispatch'
        );

        await signalLifecycleEvent(client, workflowId, duplicateEvent);
        const dedupedStatus = await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) => status.duplicateSignalsTotal === 1
        );

        expect(dedupedStatus.currentState).toBe('ready-for-dispatch');

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-duplicate-1',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-duplicate-1',
            payload: {
              assigneeId: 'tech-2',
              inventoryReserved: true,
            },
          })
        );
        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-duplicate-1',
            entityType: 'work-order',
            eventType: 'work.completed',
            idempotencyKey: 'completed-duplicate-1',
            payload: { qualityCheckPassed: true },
          })
        );

        return client.workflow.getHandle(workflowId).result();
      },
    });

    expect(result.duplicateSignalsTotal).toBe(1);
    expect(result.processedSignalsTotal).toBe(3);
  });

  it('records validation rejections and keeps the workflow open for the next signal', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-validation');
    const workflowId = 'status-engine-validation-test';

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        await client.workflow.start(perEntityLifecycleWorkflow, {
          args: [
            {
              entityId: 'wo-validation-2',
              entityType: 'work-order',
              policyId: 'work-order',
              policyVersion: 'v1',
              initialState: 'requested',
              continueAsNewAfterSignals: 10,
            },
          ],
          workflowId,
          taskQueue,
        });

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-validation-2',
            entityType: 'work-order',
            eventType: 'triage.completed',
            idempotencyKey: 'triage-validation-2',
            payload: { inventoryAvailable: true },
          })
        );
        await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) => status.currentState === 'ready-for-dispatch'
        );

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-validation-2',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-rejected-2',
            payload: {
              assigneeId: 'tech-3',
              inventoryReserved: false,
            },
          })
        );

        const rejectedStatus = await waitForLifecycleStatus(
          testEnv,
          client,
          workflowId,
          (status) =>
            status.currentState === 'ready-for-dispatch' &&
            status.lastAuditReason?.includes('Inventory must be reserved') === true
        );

        expect(rejectedStatus.terminal).toBe(false);
        expect(rejectedStatus.auditCount).toBe(1);

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-validation-2',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-approved-2',
            payload: {
              assigneeId: 'tech-3',
              inventoryReserved: true,
            },
          })
        );
        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-validation-2',
            entityType: 'work-order',
            eventType: 'work.completed',
            idempotencyKey: 'completed-validation-2',
            payload: { qualityCheckPassed: true },
          })
        );

        return client.workflow.getHandle(workflowId).result();
      },
    });

    expect(result.auditCount).toBe(1);
    expect(result.currentState).toBe('completed');
  });

  it('continues as new and carries forward state for the next execution run', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-can');
    const workflowId = 'status-engine-can-test';

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        await client.workflow.start(perEntityLifecycleWorkflow, {
          args: [
            {
              entityId: 'wo-can-1',
              entityType: 'work-order',
              policyId: 'work-order',
              policyVersion: 'v1',
              initialState: 'requested',
              continueAsNewAfterSignals: 2,
            },
          ],
          workflowId,
          taskQueue,
        });

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-can-1',
            entityType: 'work-order',
            eventType: 'triage.completed',
            idempotencyKey: 'triage-can-1',
            payload: { inventoryAvailable: true },
          })
        );
        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-can-1',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-can-1',
            payload: {
              assigneeId: 'tech-4',
              inventoryReserved: true,
            },
          })
        );
        await testEnv.sleep(1);

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-can-1',
            entityType: 'work-order',
            eventType: 'work.completed',
            idempotencyKey: 'completed-can-1',
            payload: { qualityCheckPassed: true },
          })
        );

        return client.workflow.getHandle(workflowId).result();
      },
    });

    expect(result.continueAsNewCount).toBe(1);
    expect(result.currentState).toBe('completed');
    expect(result.recentIdempotencyKeys).toEqual([
      'triage-can-1',
      'assigned-can-1',
      'completed-can-1',
    ]);
  });

  it('carries child workflow handoffs across continue-as-new boundaries', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-child');
    const workflowId = 'status-engine-child-test';
    const expectedChildWorkflowId =
      'work-order-wo-child-1-triage.completed-triage-child-1-side-effects';

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        await client.workflow.start(perEntityLifecycleWorkflow, {
          args: [
            {
              entityId: 'wo-child-1',
              entityType: 'work-order',
              policyId: 'work-order',
              policyVersion: 'v1',
              initialState: 'requested',
              continueAsNewAfterSignals: 2,
              sideEffectDelayMs: 0,
            },
          ],
          workflowId,
          taskQueue,
        });

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-child-1',
            entityType: 'work-order',
            eventType: 'triage.completed',
            idempotencyKey: 'triage-child-1',
            payload: { inventoryAvailable: true },
          })
        );

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-child-1',
            entityType: 'work-order',
            eventType: 'technician.assigned',
            idempotencyKey: 'assigned-child-1',
            payload: {
              assigneeId: 'tech-child-1',
              inventoryReserved: true,
            },
          })
        );
        await testEnv.sleep(1);

        await signalLifecycleEvent(
          client,
          workflowId,
          buildEvent({
            entityId: 'wo-child-1',
            entityType: 'work-order',
            eventType: 'work.completed',
            idempotencyKey: 'completed-child-1',
            payload: { qualityCheckPassed: true },
          })
        );

        return client.workflow.getHandle(workflowId).result();
      },
    });

    expect(result.continueAsNewCount).toBe(1);
    expect(result.childWorkflowIds).toContain(expectedChildWorkflowId);
    expect(result.currentState).toBe('completed');
  });

  it('runs the short-lived policy-driven orchestration workflow', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-policy');

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: (client) =>
        client.workflow.execute(policyDrivenOrchestrationWorkflow, {
          args: [
            {
              entityId: 'sr-policy-1',
              entityType: 'service-request',
              currentState: 'new',
              policyId: 'service-request',
              policyVersion: 'v1',
              event: buildEvent({
                entityId: 'sr-policy-1',
                entityType: 'service-request',
                eventType: 'request.reviewed',
                idempotencyKey: 'review-policy-1',
                payload: {
                  migrationReady: true,
                  riskHold: false,
                },
              }),
            },
          ],
          workflowId: 'status-engine-policy-test',
          taskQueue,
        }),
    });

    expect(result.evaluation).toMatchObject({
      outcome: 'transition',
      nextState: 'approved',
    });
  });

  it('executes migration success and compensation paths', async () => {
    const taskQueue = makeTestTaskQueue('status-engine-migration');

    const [success, compensated] = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: statusEngineActivities,
      run: async (client) => {
        const successResult = await client.workflow.execute(versionMigrationWorkflow, {
          args: [
            {
              entityId: 'wo-migration-success-2',
              entityType: 'work-order',
              policyId: 'work-order',
              fromPolicyVersion: 'v1',
              toPolicyVersion: 'v2',
              currentState: 'ready-for-dispatch',
            },
          ],
          workflowId: 'status-engine-migration-success-test',
          taskQueue,
        });

        const compensatedResult = await client.workflow.execute(versionMigrationWorkflow, {
          args: [
            {
              entityId: 'wo-migration-compensated-2',
              entityType: 'work-order',
              policyId: 'work-order',
              fromPolicyVersion: 'v1',
              toPolicyVersion: 'v2',
              currentState: 'ready-for-dispatch',
              simulateFailureAfterTranslation: true,
            },
          ],
          workflowId: 'status-engine-migration-compensated-test',
          taskQueue,
        });

        return [successResult, compensatedResult] as const;
      },
    });

    expect(success).toMatchObject({
      status: 'completed',
      previousState: 'ready-for-dispatch',
      newState: 'scheduled',
      newPolicyVersion: 'v2',
      currentPointerTable: 'entity_state_v2',
    });
    expect(compensated).toMatchObject({
      status: 'compensated',
      previousState: 'ready-for-dispatch',
      newState: 'ready-for-dispatch',
      newPolicyVersion: 'v1',
      currentPointerTable: 'entity_state_v1',
    });
  });
});
