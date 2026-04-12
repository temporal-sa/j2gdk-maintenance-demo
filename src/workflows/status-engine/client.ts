import { setTimeout as sleep } from 'node:timers/promises';

import { createTemporalClient } from '../../lib/temporal/connection.js';
import { getRuntimeConfig } from '../../lib/temporal/config.js';
import { makeWorkflowId } from '../../lib/temporal/workflow-ids.js';
import {
  domainEventSignal,
  lifecycleStatusQuery,
  perEntityLifecycleWorkflow,
  policyDrivenOrchestrationWorkflow,
  versionMigrationWorkflow,
} from './workflow.js';
import {
  lifecycleWorkflowInputSchema,
  policyEvaluationInputSchema,
  type DomainEventSignal,
  type LifecycleWorkflowStatus,
} from './schemas.js';

/**
 * Guided demo runner.
 *
 * This file is intentionally narrative: it walks a new team through the moments where Temporal adds
 * value and prints workflow state after each step.
 */
async function waitForLifecycleStatus(
  client: Awaited<ReturnType<typeof createTemporalClient>>,
  workflowId: string,
  predicate: (status: LifecycleWorkflowStatus) => boolean,
  timeoutMs = 15_000
): Promise<LifecycleWorkflowStatus> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      // Query by workflow ID instead of run ID so this helper keeps working across continue-as-new.
      const status = await client.workflow.getHandle(workflowId).query(lifecycleStatusQuery);

      if (predicate(status)) {
        return status;
      }
    } catch {
      // Continue-as-new swaps the run under the workflow ID. Polling keeps the demo readable.
    }

    await sleep(250);
  }

  throw new Error(`Timed out while waiting for lifecycle workflow ${workflowId}.`);
}

async function signalLifecycleEvent(
  client: Awaited<ReturnType<typeof createTemporalClient>>,
  workflowId: string,
  event: DomainEventSignal
): Promise<void> {
  // Small wrapper so the main narrative reads like a sequence of business events.
  await client.workflow.getHandle(workflowId).signal(domainEventSignal, event);
}

function printStatus(label: string, status: LifecycleWorkflowStatus): void {
  // Compact operator-style view of the important workflow state.
  console.info(`\n${label}`);
  console.info({
    currentState: status.currentState,
    processedSignalsTotal: status.processedSignalsTotal,
    duplicateSignalsTotal: status.duplicateSignalsTotal,
    auditCount: status.auditCount,
    continueAsNewCount: status.continueAsNewCount,
    childWorkflowIds: status.childWorkflowIds,
    lastAuditReason: status.lastAuditReason,
  });
}

async function main(): Promise<void> {
  const client = await createTemporalClient();
  const config = getRuntimeConfig();
  const lifecycleWorkflowId = makeWorkflowId('status-engine-demo');

  console.info('\nStatus Engine Demo');
  console.info(
    'This walkthrough shows signals, validation audits, child workflows, and continue-as-new.'
  );

  // Start the flagship long-lived workflow.
  await client.workflow.start(perEntityLifecycleWorkflow, {
    args: [
      lifecycleWorkflowInputSchema.parse({
        entityId: 'wo-demo-001',
        entityType: 'work-order',
        policyId: 'work-order',
        policyVersion: 'v1',
        initialState: 'requested',
        continueAsNewAfterSignals: 3,
        sideEffectDelayMs: 1_000,
      }),
    ],
    workflowId: lifecycleWorkflowId,
    taskQueue: config.temporal.taskQueues.statusEngine,
  });

  // 1. Happy-path transition.
  await signalLifecycleEvent(client, lifecycleWorkflowId, {
    entityId: 'wo-demo-001',
    entityType: 'work-order',
    eventType: 'triage.completed',
    idempotencyKey: 'triage-001',
    payload: {
      inventoryAvailable: true,
      customerTier: 'priority',
    },
    timestamp: new Date().toISOString(),
  });

  const readyForDispatch = await waitForLifecycleStatus(
    client,
    lifecycleWorkflowId,
    (status) => status.currentState === 'ready-for-dispatch'
  );
  printStatus('After triage: Temporal persisted the first durable transition.', readyForDispatch);

  // 2. Duplicate delivery; the workflow should dedupe without reapplying the transition.
  await signalLifecycleEvent(client, lifecycleWorkflowId, {
    entityId: 'wo-demo-001',
    entityType: 'work-order',
    eventType: 'triage.completed',
    idempotencyKey: 'triage-001',
    payload: {
      inventoryAvailable: true,
      customerTier: 'priority',
    },
    timestamp: new Date().toISOString(),
  });

  const deduped = await waitForLifecycleStatus(
    client,
    lifecycleWorkflowId,
    (status) => status.duplicateSignalsTotal === 1
  );
  printStatus('After duplicate signal: the workflow ignored a replayed event safely.', deduped);

  // 3. Validation veto; the workflow stays alive and records why the transition was rejected.
  await signalLifecycleEvent(client, lifecycleWorkflowId, {
    entityId: 'wo-demo-001',
    entityType: 'work-order',
    eventType: 'technician.assigned',
    idempotencyKey: 'assignment-rejected-001',
    payload: {
      assigneeId: 'tech-42',
      inventoryReserved: false,
    },
    timestamp: new Date().toISOString(),
  });

  const rejected = await waitForLifecycleStatus(
    client,
    lifecycleWorkflowId,
    (status) =>
      status.currentState === 'ready-for-dispatch' &&
      status.lastAuditReason?.includes('Inventory must be reserved') === true
  );
  printStatus(
    'After validation rejection: the workflow stayed open and wrote an audit trail instead of failing.',
    rejected
  );

  // 4. Valid assignment; the demo forces continue-as-new soon afterward so rollover is easy to see.
  await signalLifecycleEvent(client, lifecycleWorkflowId, {
    entityId: 'wo-demo-001',
    entityType: 'work-order',
    eventType: 'technician.assigned',
    idempotencyKey: 'assignment-approved-001',
    payload: {
      assigneeId: 'tech-42',
      inventoryReserved: true,
    },
    timestamp: new Date().toISOString(),
  });

  const afterContinueAsNew = await waitForLifecycleStatus(
    client,
    lifecycleWorkflowId,
    (status) => status.currentState === 'in-progress' && status.continueAsNewCount === 1
  );
  printStatus(
    'After continue-as-new: the open workflow rotated to a fresh execution without losing state.',
    afterContinueAsNew
  );

  // 5. Complete the lifecycle.
  await signalLifecycleEvent(client, lifecycleWorkflowId, {
    entityId: 'wo-demo-001',
    entityType: 'work-order',
    eventType: 'work.completed',
    idempotencyKey: 'work-completed-001',
    payload: {
      qualityCheckPassed: true,
    },
    timestamp: new Date().toISOString(),
  });

  const lifecycleResult = await client.workflow.getHandle(lifecycleWorkflowId).result();
  console.info('\nLifecycle result');
  console.info(lifecycleResult);

  // Read the last child workflow so the demo shows that side effects are first-class workflows too.
  const lastChildWorkflowId = afterContinueAsNew.childWorkflowIds.at(-1);

  if (lastChildWorkflowId) {
    const childResult = await client.workflow.getHandle(lastChildWorkflowId).result();
    console.info('\nChild workflow result');
    console.info(childResult);
  }

  // Run the short-lived evaluator to contrast with the long-lived lifecycle workflow.
  const policyEvaluation = await client.workflow.execute(policyDrivenOrchestrationWorkflow, {
    args: [
      policyEvaluationInputSchema.parse({
        entityId: 'sr-demo-001',
        entityType: 'service-request',
        currentState: 'new',
        policyId: 'service-request',
        policyVersion: 'v1',
        event: {
          entityId: 'sr-demo-001',
          entityType: 'service-request',
          eventType: 'request.reviewed',
          idempotencyKey: 'review-001',
          payload: {
            migrationReady: true,
            riskHold: false,
          },
          timestamp: new Date().toISOString(),
        },
      }),
    ],
    workflowId: makeWorkflowId('status-engine-policy-eval'),
    taskQueue: config.temporal.taskQueues.statusEngine,
  });

  console.info('\nPolicy-driven orchestration result');
  console.info(policyEvaluation);

  // Run the migration saga on a happy path and then on a compensated path.
  const migrationSuccess = await client.workflow.execute(versionMigrationWorkflow, {
    args: [
      {
        entityId: 'wo-migration-success',
        entityType: 'work-order',
        policyId: 'work-order',
        fromPolicyVersion: 'v1',
        toPolicyVersion: 'v2',
        currentState: 'ready-for-dispatch',
      },
    ],
    workflowId: makeWorkflowId('status-engine-migration-success'),
    taskQueue: config.temporal.taskQueues.statusEngine,
  });

  console.info('\nVersion migration success');
  console.info(migrationSuccess);

  const migrationCompensated = await client.workflow.execute(versionMigrationWorkflow, {
    args: [
      {
        entityId: 'wo-migration-compensated',
        entityType: 'work-order',
        policyId: 'work-order',
        fromPolicyVersion: 'v1',
        toPolicyVersion: 'v2',
        currentState: 'ready-for-dispatch',
        simulateFailureAfterTranslation: true,
      },
    ],
    workflowId: makeWorkflowId('status-engine-migration-compensated'),
    taskQueue: config.temporal.taskQueues.statusEngine,
  });

  console.info('\nVersion migration compensation');
  console.info(migrationCompensated);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
