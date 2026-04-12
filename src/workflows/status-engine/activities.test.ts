import { describe, expect, it } from 'vitest';

import {
  applyTransition,
  applyVersionTranslation,
  compensateVersionTranslation,
  fetchContextualData,
  fetchEntitySnapshot,
  getStatusEngineDemoEntity,
  invokePolicyEngine,
  planVersionMigration,
  resetStatusEngineDemoState,
  seedStatusEngineDemoEntity,
} from './activities.js';

// These tests double as executable documentation for the activity layer. Each scenario isolates one
// activity concern so new contributors can understand policy evaluation, idempotency, and migration
// without involving the full Temporal workflow runtime.
describe('status-engine activities', () => {
  it('selects the expected policy transition from the JSON definitions', async () => {
    resetStatusEngineDemoState();

    const snapshot = await fetchEntitySnapshot({
      entityId: 'wo-policy-1',
      entityType: 'work-order',
      policyId: 'work-order',
      policyVersion: 'v1',
      dataVersion: 'v1',
      initialState: 'requested',
    });
    const event = {
      entityId: 'wo-policy-1',
      entityType: 'work-order' as const,
      eventType: 'triage.completed',
      idempotencyKey: 'triage-1',
      payload: {
        inventoryAvailable: true,
      },
      timestamp: new Date().toISOString(),
    };
    const context = await fetchContextualData({
      entityType: 'work-order',
      event,
    });

    const evaluation = await invokePolicyEngine({
      snapshot,
      event,
      context,
      policyId: 'work-order',
      policyVersion: 'v1',
    });

    expect(evaluation).toMatchObject({
      outcome: 'transition',
      previousState: 'requested',
      nextState: 'ready-for-dispatch',
      reason: 'Triage completed and the work order is eligible for dispatch.',
    });
  });

  it('returns a validation rejection without failing the workflow layer', async () => {
    resetStatusEngineDemoState();
    seedStatusEngineDemoEntity({
      entityId: 'wo-validation-1',
      entityType: 'work-order',
      state: 'ready-for-dispatch',
      policyId: 'work-order',
      policyVersion: 'v1',
      dataVersion: 'v1',
      versionTable: 'entity_state_v1',
      revision: 0,
      lastUpdatedAt: new Date().toISOString(),
      metadata: {},
    });

    const snapshot = await fetchEntitySnapshot({
      entityId: 'wo-validation-1',
      entityType: 'work-order',
      policyId: 'work-order',
      policyVersion: 'v1',
      dataVersion: 'v1',
      initialState: 'ready-for-dispatch',
    });
    const event = {
      entityId: 'wo-validation-1',
      entityType: 'work-order' as const,
      eventType: 'technician.assigned',
      idempotencyKey: 'assignment-1',
      payload: {
        assigneeId: 'tech-42',
        inventoryReserved: false,
      },
      timestamp: new Date().toISOString(),
    };
    const context = await fetchContextualData({
      entityType: 'work-order',
      event,
    });

    const evaluation = await invokePolicyEngine({
      snapshot,
      event,
      context,
      policyId: 'work-order',
      policyVersion: 'v1',
    });

    expect(evaluation).toEqual({
      outcome: 'rejected',
      previousState: 'ready-for-dispatch',
      candidate: expect.objectContaining({
        policyId: 'work-order',
        policyVersion: 'v1',
      }),
      validation: {
        accepted: false,
        reasons: ['Inventory must be reserved before dispatching work.'],
      },
      explanation: 'Inventory must be reserved before dispatching work.',
    });
  });

  it('applies transitions idempotently when retries or duplicates reuse the same key', async () => {
    resetStatusEngineDemoState();

    const snapshot = await fetchEntitySnapshot({
      entityId: 'wo-idempotent-1',
      entityType: 'work-order',
      policyId: 'work-order',
      policyVersion: 'v1',
      dataVersion: 'v1',
      initialState: 'requested',
    });
    const event = {
      entityId: 'wo-idempotent-1',
      entityType: 'work-order' as const,
      eventType: 'triage.completed',
      idempotencyKey: 'triage-idempotent',
      payload: {
        inventoryAvailable: true,
      },
      timestamp: new Date().toISOString(),
    };
    const context = await fetchContextualData({
      entityType: 'work-order',
      event,
    });
    const evaluation = await invokePolicyEngine({
      snapshot,
      event,
      context,
      policyId: 'work-order',
      policyVersion: 'v1',
    });

    if (evaluation.outcome !== 'transition') {
      throw new Error('Expected a transition evaluation.');
    }

    const firstApply = await applyTransition({
      snapshot,
      evaluation,
      event,
    });
    const secondApply = await applyTransition({
      snapshot,
      evaluation,
      event,
    });
    const demoRecord = getStatusEngineDemoEntity('work-order', 'wo-idempotent-1');

    expect(firstApply.alreadyApplied).toBe(false);
    expect(secondApply.alreadyApplied).toBe(true);
    expect(demoRecord?.snapshot.revision).toBe(1);
    expect(demoRecord?.snapshot.state).toBe('ready-for-dispatch');
  });

  it('translates and compensates a version migration via the demo translation layer', async () => {
    resetStatusEngineDemoState();
    seedStatusEngineDemoEntity({
      entityId: 'wo-migration-1',
      entityType: 'work-order',
      state: 'ready-for-dispatch',
      policyId: 'work-order',
      policyVersion: 'v1',
      dataVersion: 'v1',
      versionTable: 'entity_state_v1',
      revision: 0,
      lastUpdatedAt: new Date().toISOString(),
      metadata: {},
    });

    const translation = await planVersionMigration({
      entityId: 'wo-migration-1',
      entityType: 'work-order',
      policyId: 'work-order',
      fromPolicyVersion: 'v1',
      toPolicyVersion: 'v2',
      currentState: 'ready-for-dispatch',
      dataVersion: 'v1',
    });

    expect(translation.translatedState).toBe('scheduled');
    expect(translation.currentPointerTable).toBe('entity_state_v2');

    const migratedSnapshot = await applyVersionTranslation({ translation });
    expect(migratedSnapshot.state).toBe('scheduled');
    expect(migratedSnapshot.policyVersion).toBe('v2');

    const compensatedSnapshot = await compensateVersionTranslation({ translation });
    expect(compensatedSnapshot.state).toBe('ready-for-dispatch');
    expect(compensatedSnapshot.policyVersion).toBe('v1');
    expect(compensatedSnapshot.versionTable).toBe('entity_state_v1');
  });
});
