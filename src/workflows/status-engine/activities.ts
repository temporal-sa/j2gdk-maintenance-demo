import {
  applyTransitionInputSchema,
  applyTransitionResultSchema,
  applyVersionTranslationInputSchema,
  compensateVersionTranslationInputSchema,
  contextualDataSchema,
  coordinateSideEffectsInputSchema,
  coordinateSideEffectsResultSchema,
  dispatchSideEffectInputSchema,
  emitStandardizedEventInputSchema,
  entitySnapshotSchema,
  fetchContextualDataInputSchema,
  fetchEntitySnapshotInputSchema,
  invokePolicyEngineInputSchema,
  planVersionMigrationInputSchema,
  recordAuditEventInputSchema,
  sideEffectExecutionResultSchema,
  type AppliedTransitionRecord,
  type AuditRecord,
  type EntitySnapshot,
  type MigrationTranslation,
  type PolicyEvaluationResult,
  type SideEffectExecutionResult,
  type StandardizedTransitionEvent,
} from './schemas.js';
import { evaluateStatusTransitionCandidate, validateTransitionCandidate } from './engines.js';
import { describeSideEffects, getPolicyDefinition, isTerminalState } from './policy-registry.js';
import { computeVersionTable, translateSnapshotForPolicyVersion } from './translation.js';

/**
 * Demo activities and in-memory adapters.
 *
 * Everything here is a deliberate "replaceable production seam":
 * - the in-memory map stands in for persistent storage
 * - emitted events are recorded locally instead of going to a broker
 * - side effects are captured as demo records instead of calling real integrations
 *
 * That separation is the key Temporal lesson for new teams: workflows orchestrate, activities own
 * all non-deterministic work.
 */
export interface DemoEntityRecord {
  // Current business snapshot for the entity.
  snapshot: EntitySnapshot;
  // Idempotency ledger so retries or duplicate deliveries can safely reuse prior results.
  appliedTransitionsByIdempotencyKey: Map<string, AppliedTransitionRecord>;
  // Normalized events emitted after successful transitions.
  emittedEvents: StandardizedTransitionEvent[];
  // Reasons for ignored, rejected, or otherwise notable behavior.
  audits: AuditRecord[];
  // Side effects completed by child workflows.
  sideEffects: SideEffectExecutionResult[];
  // Human-readable migration trail for the versioning demo.
  migrationJournal: string[];
}

// Process-local "database" for the demo worker.
const demoEntityRecords = new Map<string, DemoEntityRecord>();

function now(): string {
  return new Date().toISOString();
}

function recordKey(entityType: string, entityId: string): string {
  return `${entityType}:${entityId}`;
}

function ensureDemoEntityRecord(input: {
  readonly entityId: string;
  readonly entityType: EntitySnapshot['entityType'];
  readonly policyId: string;
  readonly policyVersion: string;
  readonly dataVersion: string;
  readonly initialState: string;
}): DemoEntityRecord {
  // Most activities call through here so they can work with an existing record or lazily create one
  // the first time an entity appears in the demo.
  const key = recordKey(input.entityType, input.entityId);
  const existing = demoEntityRecords.get(key);

  if (existing) {
    return existing;
  }

  const snapshot = entitySnapshotSchema.parse({
    entityId: input.entityId,
    entityType: input.entityType,
    state: input.initialState,
    policyId: input.policyId,
    policyVersion: input.policyVersion,
    dataVersion: input.dataVersion,
    versionTable: computeVersionTable(input.dataVersion),
    revision: 0,
    lastUpdatedAt: now(),
    metadata: {},
  });

  const created: DemoEntityRecord = {
    snapshot,
    appliedTransitionsByIdempotencyKey: new Map(),
    emittedEvents: [],
    audits: [],
    sideEffects: [],
    migrationJournal: [],
  };
  demoEntityRecords.set(key, created);
  return created;
}

export function resetStatusEngineDemoState(): void {
  demoEntityRecords.clear();
}

export function seedStatusEngineDemoEntity(snapshot: EntitySnapshot): void {
  // Tests seed exact snapshots when they need to start from a non-default state.
  const parsed = entitySnapshotSchema.parse(snapshot);
  demoEntityRecords.set(recordKey(parsed.entityType, parsed.entityId), {
    snapshot: parsed,
    appliedTransitionsByIdempotencyKey: new Map(),
    emittedEvents: [],
    audits: [],
    sideEffects: [],
    migrationJournal: [],
  });
}

export function getStatusEngineDemoEntity(
  entityType: string,
  entityId: string
): DemoEntityRecord | null {
  return demoEntityRecords.get(recordKey(entityType, entityId)) ?? null;
}

export async function fetchEntitySnapshot(rawInput: unknown): Promise<EntitySnapshot> {
  // In production this would usually be a database read. Returning a parsed copy keeps callers from
  // mutating the stored record accidentally.
  const input = fetchEntitySnapshotInputSchema.parse(rawInput);
  const record = ensureDemoEntityRecord(input);
  return entitySnapshotSchema.parse(record.snapshot);
}

export async function fetchContextualData(rawInput: unknown) {
  // The demo derives context from the incoming event payload, but the contract is shaped like a
  // real hydrator that might call inventory, staffing, risk, or customer-profile services.
  const input = fetchContextualDataInputSchema.parse(rawInput);
  const payload = input.event.payload;
  const customerTier =
    typeof payload.customerTier === 'string' ? payload.customerTier.toLowerCase() : null;
  const assigneeId = typeof payload.assigneeId === 'string' ? payload.assigneeId : null;

  return contextualDataSchema.parse({
    inventoryAvailable: payload.inventoryAvailable === true,
    inventoryReserved: payload.inventoryReserved === true,
    priorityCustomer: payload.priorityCustomer === true || customerTier === 'priority',
    qualityCheckPassed: payload.qualityCheckPassed === true,
    hasAssignedTechnician: assigneeId !== null,
    riskHold: payload.riskHold === true,
    migrationReady: payload.migrationReady !== false,
    assigneeId,
    tags: Array.isArray(payload.tags)
      ? payload.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
    raw: payload,
  });
}

export async function invokePolicyEngine(rawInput: unknown): Promise<PolicyEvaluationResult> {
  // This activity stitches together the declarative policy registry and the pure evaluation engine.
  // Keeping registry access outside the workflow means the workflow only sees plain data.
  const input = invokePolicyEngineInputSchema.parse(rawInput);
  const policyDefinition = getPolicyDefinition(input.policyId, input.policyVersion);
  const evaluation = evaluateStatusTransitionCandidate({
    policyDefinition,
    snapshot: input.snapshot,
    context: input.context,
    event: input.event,
  });

  if (evaluation.outcome !== 'transition') {
    return evaluation;
  }

  const validation = validateTransitionCandidate({
    snapshot: input.snapshot,
    context: input.context,
    event: input.event,
    evaluation,
  });

  if (validation.accepted) {
    return {
      ...evaluation,
      validation,
    };
  }

  return {
    outcome: 'rejected',
    previousState: evaluation.previousState,
    candidate: evaluation.candidate,
    validation,
    explanation: validation.reasons.join(' '),
  };
}

export async function applyTransition(rawInput: unknown) {
  const input = applyTransitionInputSchema.parse(rawInput);

  if (input.evaluation.outcome !== 'transition') {
    throw new Error('applyTransition can only be called with a valid transition evaluation.');
  }

  // Persisting the transition in an activity is what makes the flow safe under retries: the
  // idempotency ledger lives with the entity record, not only in workflow memory.
  const record = ensureDemoEntityRecord({
    entityId: input.snapshot.entityId,
    entityType: input.snapshot.entityType,
    policyId: input.snapshot.policyId,
    policyVersion: input.snapshot.policyVersion,
    dataVersion: input.snapshot.dataVersion,
    initialState: input.snapshot.state,
  });

  const existing = record.appliedTransitionsByIdempotencyKey.get(input.event.idempotencyKey);

  if (existing) {
    // Returning the prior result keeps retries deterministic and avoids double-applying side effects.
    return applyTransitionResultSchema.parse({
      alreadyApplied: true,
      snapshot: record.snapshot,
      transitionEvent: existing,
      sideEffects: existing.sideEffects,
      isTerminalState: isTerminalState(
        record.snapshot.policyId,
        record.snapshot.policyVersion,
        record.snapshot.state
      ),
    });
  }

  const updatedSnapshot = entitySnapshotSchema.parse({
    ...record.snapshot,
    state: input.evaluation.nextState,
    revision: record.snapshot.revision + 1,
    lastUpdatedAt: now(),
    metadata: {
      ...record.snapshot.metadata,
      ...input.event.payload,
    },
  });

  record.snapshot = updatedSnapshot;

  // The stored transition record is richer than the emitted event because persistence needs the
  // incoming event metadata for dedupe, audit, and child-workflow planning.
  const transitionEvent = {
    entityId: updatedSnapshot.entityId,
    entityType: updatedSnapshot.entityType,
    previousState: input.evaluation.previousState,
    newState: input.evaluation.nextState,
    reason: input.evaluation.reason,
    appliedPolicyVersion: updatedSnapshot.policyVersion,
    eventType: input.event.eventType,
    idempotencyKey: input.event.idempotencyKey,
    timestamp: now(),
    sideEffects: input.evaluation.sideEffects,
  } satisfies AppliedTransitionRecord;

  record.appliedTransitionsByIdempotencyKey.set(input.event.idempotencyKey, transitionEvent);

  return applyTransitionResultSchema.parse({
    alreadyApplied: false,
    snapshot: updatedSnapshot,
    transitionEvent,
    sideEffects: input.evaluation.sideEffects,
    isTerminalState: isTerminalState(
      updatedSnapshot.policyId,
      updatedSnapshot.policyVersion,
      updatedSnapshot.state
    ),
  });
}

export async function emitStandardizedEvent(
  rawInput: unknown
): Promise<StandardizedTransitionEvent> {
  // In production this would likely publish to a bus. The demo records emitted events locally so
  // tests and the CLI runner can inspect what would have been sent downstream.
  const input = emitStandardizedEventInputSchema.parse(rawInput);
  const record = getStatusEngineDemoEntity(input.entityType, input.transitionEvent.entityId);

  if (!record) {
    throw new Error(
      `Cannot emit an event for ${input.entityType}:${input.transitionEvent.entityId}; no demo record exists.`
    );
  }

  record.emittedEvents.push(input.transitionEvent);
  return input.transitionEvent;
}

export async function recordAuditEvent(rawInput: unknown): Promise<AuditRecord> {
  // The workflow records audits for duplicates, no-match outcomes, and validation vetoes without
  // failing the whole execution.
  const input = recordAuditEventInputSchema.parse(rawInput);
  const record = ensureDemoEntityRecord({
    entityId: input.entityId,
    entityType: input.entityType,
    policyId: input.entityType,
    policyVersion: 'v1',
    dataVersion: 'v1',
    initialState: 'unknown',
  });

  record.audits.push(input);
  return input;
}

export async function coordinateSideEffects(rawInput: unknown) {
  // The parent workflow computes a deterministic child workflow ID in an activity so the workflow
  // only needs to start the resulting side-effect plan.
  const input = coordinateSideEffectsInputSchema.parse(rawInput);

  return coordinateSideEffectsResultSchema.parse({
    entityId: input.entityId,
    entityType: input.entityType,
    childWorkflowId: `${input.entityType}-${input.entityId}-${input.transitionEvent.eventType}-${input.transitionEvent.idempotencyKey}-side-effects`,
    delayMs: input.delayMs,
    transitionEvent: input.transitionEvent,
    sideEffects: input.sideEffects,
  });
}

export async function dispatchSideEffect(rawInput: unknown): Promise<SideEffectExecutionResult> {
  // Each action is recorded separately so the child workflow can be inspected after it finishes.
  const input = dispatchSideEffectInputSchema.parse(rawInput);
  const record = ensureDemoEntityRecord({
    entityId: input.entityId,
    entityType: input.entityType,
    policyId: input.transitionEvent.appliedPolicyVersion.startsWith('v2')
      ? 'work-order'
      : input.transitionEvent.entityType,
    policyVersion: input.transitionEvent.appliedPolicyVersion,
    dataVersion: input.transitionEvent.appliedPolicyVersion.startsWith('v2') ? 'v2' : 'v1',
    initialState: input.transitionEvent.newState,
  });

  const result = sideEffectExecutionResultSchema.parse({
    childWorkflowId: input.childWorkflowId,
    entityId: input.entityId,
    actionType: input.actionType,
    completedAt: now(),
    detail: `${input.actionType} executed after ${input.transitionEvent.eventType}.`,
  });

  record.sideEffects.push(result);
  return result;
}

export async function planVersionMigration(rawInput: unknown): Promise<MigrationTranslation> {
  // Planning is separate from applying so the workflow can model migration as a small saga:
  // compute translation -> apply -> compensate on failure if needed.
  const input = planVersionMigrationInputSchema.parse(rawInput);
  const record = ensureDemoEntityRecord({
    entityId: input.entityId,
    entityType: input.entityType,
    policyId: input.policyId,
    policyVersion: input.fromPolicyVersion,
    dataVersion: input.dataVersion,
    initialState: input.currentState,
  });

  return translateSnapshotForPolicyVersion({
    snapshot: record.snapshot,
    toPolicyVersion: input.toPolicyVersion,
  });
}

export async function applyVersionTranslation(rawInput: unknown): Promise<EntitySnapshot> {
  const input = applyVersionTranslationInputSchema.parse(rawInput);
  const record = getStatusEngineDemoEntity(
    input.translation.entityType,
    input.translation.entityId
  );

  if (!record) {
    throw new Error(
      `Cannot migrate ${input.translation.entityType}:${input.translation.entityId}; entity was not seeded.`
    );
  }

  // This models the "commit the new version pointers and translated state" step.
  record.snapshot = entitySnapshotSchema.parse({
    ...record.snapshot,
    state: input.translation.translatedState,
    policyVersion: input.translation.toPolicyVersion,
    dataVersion: input.translation.dataVersion,
    versionTable: input.translation.currentPointerTable,
    revision: record.snapshot.revision + 1,
    lastUpdatedAt: now(),
  });
  record.migrationJournal.push(...input.translation.journal);
  return record.snapshot;
}

export async function compensateVersionTranslation(rawInput: unknown): Promise<EntitySnapshot> {
  const input = compensateVersionTranslationInputSchema.parse(rawInput);
  const record = getStatusEngineDemoEntity(
    input.translation.entityType,
    input.translation.entityId
  );

  if (!record) {
    throw new Error(
      `Cannot compensate ${input.translation.entityType}:${input.translation.entityId}; entity was not seeded.`
    );
  }

  // Compensation rewinds the entity to its previous policy/data version after a simulated
  // downstream failure. That is enough to explain rollback in a starter project.
  record.snapshot = entitySnapshotSchema.parse({
    ...record.snapshot,
    state: input.translation.previousState,
    policyVersion: input.translation.fromPolicyVersion,
    dataVersion: 'v1',
    versionTable: computeVersionTable('v1'),
    revision: record.snapshot.revision + 1,
    lastUpdatedAt: now(),
  });
  record.migrationJournal.push(
    `Compensated migration from ${input.translation.toPolicyVersion} back to ${input.translation.fromPolicyVersion}.`
  );
  return record.snapshot;
}

export function summarizeDemoEntity(entityType: string, entityId: string): string {
  // Convenience helper used by the demo to print a compact operator-friendly summary.
  const record = getStatusEngineDemoEntity(entityType, entityId);

  if (!record) {
    return `No demo state exists for ${entityType}:${entityId}.`;
  }

  return [
    `state=${record.snapshot.state}`,
    `policy=${record.snapshot.policyId}@${record.snapshot.policyVersion}`,
    `audits=${record.audits.length}`,
    `emittedEvents=${record.emittedEvents.length}`,
    describeSideEffects(record.sideEffects.map((entry) => entry.actionType)),
  ].join(' | ');
}

// Export the activity collection as a single object so workers and tests register the exact same
// set of capabilities.
export const statusEngineActivities = {
  fetchEntitySnapshot,
  fetchContextualData,
  invokePolicyEngine,
  applyTransition,
  emitStandardizedEvent,
  recordAuditEvent,
  coordinateSideEffects,
  dispatchSideEffect,
  planVersionMigration,
  applyVersionTranslation,
  compensateVersionTranslation,
};

export type StatusEngineActivities = typeof statusEngineActivities;
