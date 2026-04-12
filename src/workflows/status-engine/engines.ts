import {
  contextualDataSchema,
  entitySnapshotSchema,
  transitionCandidateSchema,
  validationResultSchema,
  type ContextualData,
  type DomainEventSignal,
  type EntitySnapshot,
  type PolicyDefinition,
  type PolicyEvaluationResult,
  type ValidationResult,
} from './schemas.js';

/**
 * Pure evaluation layer.
 *
 * These helpers never talk to Temporal, storage, or the network. That makes them safe to call from
 * workflow-driven orchestration because they behave like pure functions over already-fetched data.
 */
interface ConditionContext {
  readonly snapshot: EntitySnapshot;
  readonly context: ContextualData;
  readonly event: DomainEventSignal;
}

type ConditionEvaluator = (context: ConditionContext) => boolean;

// Starter-safe condition registry.
//
// Instead of evaluating arbitrary expressions from policy JSON, the demo maps condition names to
// vetted functions. Teams can later swap this seam for a richer rule system if they need one.
const conditionEvaluators: Record<string, ConditionEvaluator> = {
  'inventory-or-priority': ({ context }) => context.inventoryAvailable || context.priorityCustomer,
  'has-assignee': ({ context }) => context.hasAssignedTechnician,
  'quality-check-passed': ({ context }) => context.qualityCheckPassed,
  'no-risk-hold': ({ context }) => !context.riskHold,
};

function explainMatchedConditions(conditions: readonly string[]): string {
  if (conditions.length === 0) {
    return 'Matched an unconditional transition.';
  }

  return `Matched policy conditions: ${conditions.join(', ')}`;
}

export function evaluateStatusTransitionCandidate({
  policyDefinition,
  snapshot,
  context,
  event,
}: {
  readonly policyDefinition: PolicyDefinition;
  readonly snapshot: EntitySnapshot;
  readonly context: ContextualData;
  readonly event: DomainEventSignal;
}): PolicyEvaluationResult {
  // Re-parse at the engine boundary so failures are localized here if upstream callers evolve.
  const parsedSnapshot = entitySnapshotSchema.parse(snapshot);
  const parsedContext = contextualDataSchema.parse(context);

  // "First matching transition wins" keeps the starter rules easy to reason about.
  const transition = policyDefinition.transitions.find((candidate) => {
    if (candidate.onEvent !== event.eventType || candidate.fromState !== parsedSnapshot.state) {
      return false;
    }

    return candidate.conditions.every((conditionName) => {
      const evaluator = conditionEvaluators[conditionName];

      if (!evaluator) {
        throw new Error(`No condition evaluator registered for "${conditionName}"`);
      }

      return evaluator({ snapshot: parsedSnapshot, context: parsedContext, event });
    });
  });

  // A no-match result is a valid orchestration outcome, not an exception.
  if (!transition) {
    return {
      outcome: 'no-match',
      previousState: parsedSnapshot.state,
      explanation: `No policy transition matched ${event.eventType} from ${parsedSnapshot.state}.`,
    };
  }

  // The candidate carries enough detail to explain the match in logs, queries, and tests.
  const candidate = transitionCandidateSchema.parse({
    policyId: policyDefinition.policyId,
    policyVersion: policyDefinition.version,
    transition,
    matchedConditions: transition.conditions,
    explanation: explainMatchedConditions(transition.conditions),
  });

  return {
    outcome: 'transition',
    previousState: parsedSnapshot.state,
    nextState: transition.toState,
    candidate,
    validation: validationResultSchema.parse({
      accepted: true,
      reasons: [],
    }),
    reason: transition.reason,
    sideEffects: transition.sideEffects,
  };
}

export function validateTransitionCandidate({
  snapshot,
  context,
  event,
  evaluation,
}: {
  readonly snapshot: EntitySnapshot;
  readonly context: ContextualData;
  readonly event: DomainEventSignal;
  readonly evaluation: PolicyEvaluationResult;
}): ValidationResult {
  // Validation only matters after a policy matched; no-match cases are handled at the workflow layer.
  if (evaluation.outcome !== 'transition') {
    return validationResultSchema.parse({
      accepted: true,
      reasons: [],
    });
  }

  const reasons: string[] = [];

  // These rules are intentionally readable and business-oriented so new teams can map them directly
  // to operating procedures.
  if (evaluation.nextState === 'in-progress' || evaluation.nextState === 'dispatched') {
    if (!context.inventoryReserved) {
      reasons.push('Inventory must be reserved before dispatching work.');
    }
  }

  if (
    (event.eventType === 'work.completed' || evaluation.nextState === 'completed') &&
    !context.qualityCheckPassed
  ) {
    reasons.push('Quality checks must pass before a work order can complete.');
  }

  if (context.riskHold) {
    reasons.push('A risk hold is active, so the transition cannot proceed.');
  }

  if (snapshot.entityType === 'service-request' && event.eventType === 'request.reviewed') {
    if (!context.migrationReady) {
      reasons.push('The service request is not ready for fulfillment handoff.');
    }
  }

  return validationResultSchema.parse({
    accepted: reasons.length === 0,
    reasons,
  });
}
