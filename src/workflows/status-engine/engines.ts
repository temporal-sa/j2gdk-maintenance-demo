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

interface ConditionContext {
  readonly snapshot: EntitySnapshot;
  readonly context: ContextualData;
  readonly event: DomainEventSignal;
}

type ConditionEvaluator = (context: ConditionContext) => boolean;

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
  const parsedSnapshot = entitySnapshotSchema.parse(snapshot);
  const parsedContext = contextualDataSchema.parse(context);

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

  if (!transition) {
    return {
      outcome: 'no-match',
      previousState: parsedSnapshot.state,
      explanation: `No policy transition matched ${event.eventType} from ${parsedSnapshot.state}.`,
    };
  }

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
  if (evaluation.outcome !== 'transition') {
    return validationResultSchema.parse({
      accepted: true,
      reasons: [],
    });
  }

  const reasons: string[] = [];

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
