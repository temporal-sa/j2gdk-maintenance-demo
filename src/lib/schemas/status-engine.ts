import { z } from 'zod';

/**
 * Shared status-engine contracts.
 *
 * This file is the canonical contract layer for the demo: workflows, activities, tests, and the
 * CLI runner all agree on these shapes. The sections below are grouped by responsibility so new
 * contributors can read the file top to bottom like a glossary of the entire starter.
 */
const isoTimestampSchema = z.string().datetime();
const stringMapSchema = z.record(z.string(), z.unknown());

export const entityTypeSchema = z.enum(['work-order', 'service-request']);
export const sideEffectActionTypeSchema = z.enum([
  'notify-assignee',
  'publish-webhook',
  'refresh-search-index',
]);

// Signals are the public input to the long-lived lifecycle workflow. They model business events
// that already happened elsewhere and now need durable orchestration.
export const domainEventSignalSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  eventType: z.string().min(1),
  idempotencyKey: z.string().min(1),
  payload: stringMapSchema.default({}),
  timestamp: isoTimestampSchema,
});

// Policy JSON files stay declarative: event + current state + named conditions -> next state.
export const policyTransitionSchema = z.object({
  onEvent: z.string().min(1),
  fromState: z.string().min(1),
  toState: z.string().min(1),
  conditions: z.array(z.string().min(1)).default([]),
  reason: z.string().min(1),
  sideEffects: z.array(sideEffectActionTypeSchema).default([]),
});

// Each policy version is a data artifact that the engine can load and evaluate independently from
// the version of worker code currently running.
export const policyDefinitionSchema = z.object({
  policyId: z.string().min(1),
  entityType: entityTypeSchema,
  version: z.string().min(1),
  initialState: z.string().min(1),
  terminalStates: z.array(z.string().min(1)).default([]),
  transitions: z.array(policyTransitionSchema).min(1),
});

// The persisted business snapshot for one entity. In the demo this lives in memory; in production
// it would usually come from a database or document store.
export const entitySnapshotSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  state: z.string().min(1),
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
  dataVersion: z.string().min(1),
  versionTable: z.string().min(1),
  revision: z.number().int().nonnegative(),
  lastUpdatedAt: isoTimestampSchema,
  metadata: stringMapSchema.default({}),
});

// Hydrated context gathered alongside the snapshot before evaluating policies or validations.
export const contextualDataSchema = z.object({
  inventoryAvailable: z.boolean().default(false),
  inventoryReserved: z.boolean().default(false),
  priorityCustomer: z.boolean().default(false),
  qualityCheckPassed: z.boolean().default(false),
  hasAssignedTechnician: z.boolean().default(false),
  riskHold: z.boolean().default(false),
  migrationReady: z.boolean().default(true),
  assigneeId: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  raw: stringMapSchema.default({}),
});

// Rich explanation of the transition the engine matched.
export const transitionCandidateSchema = z.object({
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
  transition: policyTransitionSchema,
  matchedConditions: z.array(z.string()),
  explanation: z.string(),
});

// Validation stays separate from policy matching so teams can evolve those concerns independently.
export const validationResultSchema = z.object({
  accepted: z.boolean(),
  reasons: z.array(z.string()).default([]),
});

// The orchestration workflow branches on this union:
// - `transition`: a policy matched and validation passed
// - `rejected`: a policy matched but validation vetoed it
// - `no-match`: no transition applies to the incoming event/state pair
export const policyEvaluationResultSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('transition'),
    previousState: z.string().min(1),
    nextState: z.string().min(1),
    candidate: transitionCandidateSchema,
    validation: validationResultSchema,
    reason: z.string().min(1),
    sideEffects: z.array(sideEffectActionTypeSchema),
  }),
  z.object({
    outcome: z.literal('rejected'),
    previousState: z.string().min(1),
    candidate: transitionCandidateSchema,
    validation: validationResultSchema,
    explanation: z.string().min(1),
  }),
  z.object({
    outcome: z.literal('no-match'),
    previousState: z.string().min(1),
    explanation: z.string().min(1),
  }),
]);

// Standardized event emitted after a successful transition. This is intentionally smaller than the
// internal transition record so downstream consumers get a stable contract.
export const standardizedTransitionEventSchema = z.object({
  entityId: z.string().min(1),
  previousState: z.string().min(1),
  newState: z.string().min(1),
  reason: z.string().min(1),
  appliedPolicyVersion: z.string().min(1),
  timestamp: isoTimestampSchema,
});

// The activity layer stores a richer version of the transition because idempotency and side-effect
// planning depend on the original event metadata.
export const appliedTransitionRecordSchema = standardizedTransitionEventSchema.extend({
  entityType: entityTypeSchema,
  eventType: z.string().min(1),
  idempotencyKey: z.string().min(1),
  sideEffects: z.array(sideEffectActionTypeSchema).default([]),
});

// Durable explanation for "why nothing changed" or "why this signal was ignored".
export const auditRecordSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  eventType: z.string().min(1),
  idempotencyKey: z.string().min(1),
  reason: z.string().min(1),
  timestamp: isoTimestampSchema,
  detail: stringMapSchema.default({}),
});

// Explicit state bundle carried into the next run when the lifecycle workflow continues as new.
export const lifecycleCarryForwardSchema = z.object({
  currentState: z.string().min(1),
  policyVersion: z.string().min(1),
  dataVersion: z.string().min(1),
  processedSignalsTotal: z.number().int().nonnegative().default(0),
  duplicateSignalsTotal: z.number().int().nonnegative().default(0),
  auditCount: z.number().int().nonnegative().default(0),
  continueAsNewCount: z.number().int().nonnegative().default(0),
  recentIdempotencyKeys: z.array(z.string().min(1)).default([]),
  recentTransitions: z.array(standardizedTransitionEventSchema).default([]),
  childWorkflowIds: z.array(z.string().min(1)).default([]),
  pendingSignals: z.array(domainEventSignalSchema).default([]),
  lastAuditReason: z.string().nullable().default(null),
});

// Entry contract for the flagship long-lived workflow. The defaults are demo-oriented so teams can
// observe continue-as-new locally without waiting for thousands of events.
export const lifecycleWorkflowInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
  initialState: z.string().min(1),
  dataVersion: z.string().min(1).default('v1'),
  continueAsNewAfterSignals: z.coerce.number().int().positive().max(1_000).default(3),
  dedupeWindowSize: z.coerce.number().int().positive().max(200).default(20),
  sideEffectDelayMs: z.coerce.number().int().nonnegative().max(60_000).default(2_000),
  autoCompleteOnTerminalState: z.boolean().default(true),
  carriedState: lifecycleCarryForwardSchema.optional(),
});

// Rich query contract used while the workflow is still listening for new signals.
export const lifecycleWorkflowStatusSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  currentState: z.string().min(1),
  policyVersion: z.string().min(1),
  dataVersion: z.string().min(1),
  processedSignalsTotal: z.number().int().nonnegative(),
  currentRunSignalCount: z.number().int().nonnegative(),
  duplicateSignalsTotal: z.number().int().nonnegative(),
  auditCount: z.number().int().nonnegative(),
  continueAsNewCount: z.number().int().nonnegative(),
  bufferedSignals: z.number().int().nonnegative(),
  recentIdempotencyKeys: z.array(z.string().min(1)),
  recentTransitions: z.array(standardizedTransitionEventSchema),
  childWorkflowIds: z.array(z.string().min(1)),
  lastEventType: z.string().nullable(),
  lastAuditReason: z.string().nullable(),
  terminal: z.boolean(),
});

// Final completion payload for the lifecycle workflow.
export const lifecycleWorkflowOutputSchema = lifecycleWorkflowStatusSchema.extend({
  completionReason: z.string().min(1),
});

// Entry contract for the short-lived orchestration workflow that performs one-shot policy
// evaluation without starting a multi-year entity workflow.
export const policyEvaluationInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  currentState: z.string().min(1),
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
  dataVersion: z.string().min(1).default('v1'),
  event: domainEventSignalSchema,
});

// The short-lived evaluator returns the full hydrated view so teams can inspect every layer.
export const policyDrivenOrchestrationOutputSchema = z.object({
  snapshot: entitySnapshotSchema,
  context: contextualDataSchema,
  evaluation: policyEvaluationResultSchema,
});

// Child workflow contract for decoupled side effects.
export const sideChainedActionInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  childWorkflowId: z.string().min(1),
  delayMs: z.coerce.number().int().nonnegative().max(60_000).default(0),
  transitionEvent: appliedTransitionRecordSchema,
  sideEffects: z.array(sideEffectActionTypeSchema).min(1),
});

// Individual action result recorded by the child workflow.
export const sideEffectExecutionResultSchema = z.object({
  childWorkflowId: z.string().min(1),
  entityId: z.string().min(1),
  actionType: sideEffectActionTypeSchema,
  completedAt: isoTimestampSchema,
  detail: z.string().min(1),
});

export const sideChainedActionOutputSchema = z.object({
  childWorkflowId: z.string().min(1),
  executed: z.array(sideEffectExecutionResultSchema),
});

// Entry contract for the migration workflow. The failure flag exists to make the compensation path
// easy to demonstrate in a local starter project.
export const versionMigrationInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  policyId: z.string().min(1),
  fromPolicyVersion: z.string().min(1),
  toPolicyVersion: z.string().min(1),
  currentState: z.string().min(1),
  dataVersion: z.string().min(1).default('v1'),
  simulateFailureAfterTranslation: z.boolean().default(false),
});

// Business-facing result of a migration run.
export const versionMigrationOutputSchema = z.object({
  status: z.enum(['completed', 'compensated']),
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  previousState: z.string().min(1),
  newState: z.string().min(1),
  previousPolicyVersion: z.string().min(1),
  newPolicyVersion: z.string().min(1),
  currentPointerTable: z.string().min(1),
  journal: z.array(z.string().min(1)),
});

// Activity payloads start here. They mirror the activity functions one-for-one so the workflow can
// proxy strongly typed activities without repeating contract definitions.
export const fetchEntitySnapshotInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
  dataVersion: z.string().min(1),
  initialState: z.string().min(1),
});

export const fetchContextualDataInputSchema = z.object({
  entityType: entityTypeSchema,
  event: domainEventSignalSchema,
});

export const invokePolicyEngineInputSchema = z.object({
  snapshot: entitySnapshotSchema,
  event: domainEventSignalSchema,
  context: contextualDataSchema,
  policyId: z.string().min(1),
  policyVersion: z.string().min(1),
});

export const applyTransitionInputSchema = z.object({
  snapshot: entitySnapshotSchema,
  evaluation: policyEvaluationResultSchema,
  event: domainEventSignalSchema,
});

export const applyTransitionResultSchema = z.object({
  alreadyApplied: z.boolean(),
  snapshot: entitySnapshotSchema,
  transitionEvent: appliedTransitionRecordSchema,
  sideEffects: z.array(sideEffectActionTypeSchema),
  isTerminalState: z.boolean(),
});

export const emitStandardizedEventInputSchema = z.object({
  transitionEvent: standardizedTransitionEventSchema,
  entityType: entityTypeSchema,
});

export const recordAuditEventInputSchema = auditRecordSchema;

export const coordinateSideEffectsInputSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  transitionEvent: appliedTransitionRecordSchema,
  sideEffects: z.array(sideEffectActionTypeSchema).min(1),
  delayMs: z.coerce.number().int().nonnegative().max(60_000).default(0),
});

export const coordinateSideEffectsResultSchema = sideChainedActionInputSchema;

export const dispatchSideEffectInputSchema = z.object({
  childWorkflowId: z.string().min(1),
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  actionType: sideEffectActionTypeSchema,
  transitionEvent: appliedTransitionRecordSchema,
});

export const migrationTranslationSchema = z.object({
  entityId: z.string().min(1),
  entityType: entityTypeSchema,
  policyId: z.string().min(1),
  previousState: z.string().min(1),
  translatedState: z.string().min(1),
  fromPolicyVersion: z.string().min(1),
  toPolicyVersion: z.string().min(1),
  dataVersion: z.string().min(1),
  currentPointerTable: z.string().min(1),
  journal: z.array(z.string().min(1)),
});

export const planVersionMigrationInputSchema = versionMigrationInputSchema.omit({
  simulateFailureAfterTranslation: true,
});

export const applyVersionTranslationInputSchema = z.object({
  translation: migrationTranslationSchema,
});

export const compensateVersionTranslationInputSchema = z.object({
  translation: migrationTranslationSchema,
});

// Exported type aliases intentionally live next to the runtime schemas so callers can choose either
// compile-time or runtime contracts from the same source.
//
// `z.input` is used for external entrypoints where defaults/coercion may apply.
// `z.output` is used for already-parsed data the rest of the system can trust.
export type EntityType = z.output<typeof entityTypeSchema>;
export type SideEffectActionType = z.output<typeof sideEffectActionTypeSchema>;
export type DomainEventSignal = z.output<typeof domainEventSignalSchema>;
export type PolicyTransition = z.output<typeof policyTransitionSchema>;
export type PolicyDefinition = z.output<typeof policyDefinitionSchema>;
export type EntitySnapshot = z.output<typeof entitySnapshotSchema>;
export type ContextualData = z.output<typeof contextualDataSchema>;
export type TransitionCandidate = z.output<typeof transitionCandidateSchema>;
export type ValidationResult = z.output<typeof validationResultSchema>;
export type PolicyEvaluationResult = z.output<typeof policyEvaluationResultSchema>;
export type StandardizedTransitionEvent = z.output<typeof standardizedTransitionEventSchema>;
export type AppliedTransitionRecord = z.output<typeof appliedTransitionRecordSchema>;
export type AuditRecord = z.output<typeof auditRecordSchema>;
export type LifecycleCarryForward = z.output<typeof lifecycleCarryForwardSchema>;
export type LifecycleWorkflowInput = z.input<typeof lifecycleWorkflowInputSchema>;
export type LifecycleWorkflowStatus = z.output<typeof lifecycleWorkflowStatusSchema>;
export type LifecycleWorkflowOutput = z.output<typeof lifecycleWorkflowOutputSchema>;
export type PolicyEvaluationInput = z.input<typeof policyEvaluationInputSchema>;
export type PolicyDrivenOrchestrationOutput = z.output<
  typeof policyDrivenOrchestrationOutputSchema
>;
export type SideChainedActionInput = z.input<typeof sideChainedActionInputSchema>;
export type SideEffectExecutionResult = z.output<typeof sideEffectExecutionResultSchema>;
export type SideChainedActionOutput = z.output<typeof sideChainedActionOutputSchema>;
export type VersionMigrationInput = z.input<typeof versionMigrationInputSchema>;
export type VersionMigrationOutput = z.output<typeof versionMigrationOutputSchema>;
export type FetchEntitySnapshotInput = z.input<typeof fetchEntitySnapshotInputSchema>;
export type FetchContextualDataInput = z.input<typeof fetchContextualDataInputSchema>;
export type InvokePolicyEngineInput = z.input<typeof invokePolicyEngineInputSchema>;
export type ApplyTransitionInput = z.input<typeof applyTransitionInputSchema>;
export type ApplyTransitionResult = z.output<typeof applyTransitionResultSchema>;
export type EmitStandardizedEventInput = z.input<typeof emitStandardizedEventInputSchema>;
export type RecordAuditEventInput = z.input<typeof recordAuditEventInputSchema>;
export type CoordinateSideEffectsInput = z.input<typeof coordinateSideEffectsInputSchema>;
export type CoordinateSideEffectsResult = z.output<typeof coordinateSideEffectsResultSchema>;
export type DispatchSideEffectInput = z.input<typeof dispatchSideEffectInputSchema>;
export type MigrationTranslation = z.output<typeof migrationTranslationSchema>;
export type PlanVersionMigrationInput = z.input<typeof planVersionMigrationInputSchema>;
