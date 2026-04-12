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

export interface DemoEntityRecord {
  snapshot: EntitySnapshot;
  appliedTransitionsByIdempotencyKey: Map<string, AppliedTransitionRecord>;
  emittedEvents: StandardizedTransitionEvent[];
  audits: AuditRecord[];
  sideEffects: SideEffectExecutionResult[];
  migrationJournal: string[];
}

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
  const input = fetchEntitySnapshotInputSchema.parse(rawInput);
  const record = ensureDemoEntityRecord(input);
  return entitySnapshotSchema.parse(record.snapshot);
}

export async function fetchContextualData(rawInput: unknown) {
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
