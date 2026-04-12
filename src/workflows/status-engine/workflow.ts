import {
  ParentClosePolicy,
  condition,
  continueAsNew,
  defineQuery,
  defineSignal,
  log,
  proxyActivities,
  setHandler,
  sleep,
  startChild,
} from '@temporalio/workflow';

import { defaultActivityRetryPolicy } from '../../lib/temporal/retries.js';
import type { StatusEngineActivities } from './activities.js';
import {
  domainEventSignalSchema,
  lifecycleWorkflowInputSchema,
  lifecycleWorkflowOutputSchema,
  lifecycleWorkflowStatusSchema,
  policyDrivenOrchestrationOutputSchema,
  policyEvaluationInputSchema,
  sideChainedActionInputSchema,
  sideChainedActionOutputSchema,
  versionMigrationInputSchema,
  versionMigrationOutputSchema,
  type DomainEventSignal,
  type LifecycleWorkflowInput,
  type LifecycleWorkflowOutput,
  type LifecycleWorkflowStatus,
  type PolicyDrivenOrchestrationOutput,
  type PolicyEvaluationInput,
  type SideChainedActionInput,
  type SideChainedActionOutput,
  type StandardizedTransitionEvent,
  type VersionMigrationInput,
  type VersionMigrationOutput,
} from './schemas.js';

/**
 * Workflow layer for the status-engine demo.
 *
 * This file intentionally demonstrates several Temporal concepts in one package:
 * - a long-lived, signal-driven entity workflow
 * - read-only queries for workflow state
 * - child workflows for decoupled side effects
 * - continue-as-new for history control
 * - a short-lived orchestration workflow
 * - a compensation-style migration workflow
 */
const {
  applyTransition,
  applyVersionTranslation,
  compensateVersionTranslation,
  coordinateSideEffects,
  dispatchSideEffect,
  emitStandardizedEvent,
  fetchContextualData,
  fetchEntitySnapshot,
  invokePolicyEngine,
  planVersionMigration,
  recordAuditEvent,
} = proxyActivities<StatusEngineActivities>({
  startToCloseTimeout: '10s',
  retry: defaultActivityRetryPolicy,
});

// Signals and queries form the public API of the long-lived lifecycle workflow.
export const domainEventSignal = defineSignal<[DomainEventSignal]>('domainEvent');
export const lifecycleStatusQuery = defineQuery<LifecycleWorkflowStatus>('lifecycleStatus');

function summarizeTransitionHistory(history: readonly StandardizedTransitionEvent[]) {
  // Queries stay readable when we keep only the most recent few transitions.
  return history.slice(-5);
}

export async function sideChainedActionWorkflow(
  rawInput: SideChainedActionInput
): Promise<SideChainedActionOutput> {
  const input = sideChainedActionInputSchema.parse(rawInput);

  // Keep the side-effect workflow independent from the parent lifecycle workflow so it can
  // survive continue-as-new boundaries and demonstrate ParentClosePolicy.ABANDON in action.
  if (input.delayMs > 0) {
    await sleep(`${input.delayMs}ms`);
  }

  const executed: Awaited<ReturnType<typeof dispatchSideEffect>>[] = [];

  for (const actionType of input.sideEffects) {
    executed.push(
      await dispatchSideEffect({
        childWorkflowId: input.childWorkflowId,
        entityId: input.entityId,
        entityType: input.entityType,
        actionType,
        transitionEvent: input.transitionEvent,
      })
    );
  }

  return sideChainedActionOutputSchema.parse({
    childWorkflowId: input.childWorkflowId,
    executed,
  });
}

export async function policyDrivenOrchestrationWorkflow(
  rawInput: PolicyEvaluationInput
): Promise<PolicyDrivenOrchestrationOutput> {
  const input = policyEvaluationInputSchema.parse(rawInput);
  // Hydrate the world in parallel first, then evaluate once all side-effectful reads complete.
  const [snapshot, context] = await Promise.all([
    fetchEntitySnapshot({
      entityId: input.entityId,
      entityType: input.entityType,
      policyId: input.policyId,
      policyVersion: input.policyVersion,
      dataVersion: input.dataVersion,
      initialState: input.currentState,
    }),
    fetchContextualData({
      entityType: input.entityType,
      event: input.event,
    }),
  ]);

  const evaluation = await invokePolicyEngine({
    snapshot,
    context,
    event: input.event,
    policyId: input.policyId,
    policyVersion: input.policyVersion,
  });

  return policyDrivenOrchestrationOutputSchema.parse({
    snapshot,
    context,
    evaluation,
  });
}

export async function versionMigrationWorkflow(
  rawInput: VersionMigrationInput
): Promise<VersionMigrationOutput> {
  const input = versionMigrationInputSchema.parse(rawInput);
  // Step 1: compute the translated snapshot and pointer changes we intend to apply.
  const translation = await planVersionMigration({
    entityId: input.entityId,
    entityType: input.entityType,
    policyId: input.policyId,
    fromPolicyVersion: input.fromPolicyVersion,
    toPolicyVersion: input.toPolicyVersion,
    currentState: input.currentState,
    dataVersion: input.dataVersion,
  });

  try {
    // Step 2: apply the translated state.
    const updatedSnapshot = await applyVersionTranslation({ translation });

    if (input.simulateFailureAfterTranslation) {
      throw new Error('Simulated downstream failure after translation.');
    }

    return versionMigrationOutputSchema.parse({
      status: 'completed',
      entityId: input.entityId,
      entityType: input.entityType,
      previousState: translation.previousState,
      newState: updatedSnapshot.state,
      previousPolicyVersion: input.fromPolicyVersion,
      newPolicyVersion: input.toPolicyVersion,
      currentPointerTable: updatedSnapshot.versionTable,
      journal: translation.journal,
    });
  } catch (error) {
    // If anything after the translation step fails, compensate back to the previous version.
    const compensatedSnapshot = await compensateVersionTranslation({ translation });
    log.warn('Version migration compensated after failure.', {
      entityId: input.entityId,
      error: error instanceof Error ? error.message : String(error),
    });

    return versionMigrationOutputSchema.parse({
      status: 'compensated',
      entityId: input.entityId,
      entityType: input.entityType,
      previousState: translation.previousState,
      newState: compensatedSnapshot.state,
      previousPolicyVersion: input.fromPolicyVersion,
      newPolicyVersion: compensatedSnapshot.policyVersion,
      currentPointerTable: compensatedSnapshot.versionTable,
      journal: [...translation.journal, 'Compensation restored the previous snapshot.'],
    });
  }
}

export async function perEntityLifecycleWorkflow(
  rawInput: LifecycleWorkflowInput
): Promise<LifecycleWorkflowOutput> {
  const input = lifecycleWorkflowInputSchema.parse(rawInput);
  const carriedState = input.carriedState;
  // All workflow state is plain serializable data. That keeps replay safe and makes
  // continue-as-new explicit: the next run receives exactly what we decide to carry forward.
  const pendingSignals: DomainEventSignal[] = [...(carriedState?.pendingSignals ?? [])];
  let currentState = carriedState?.currentState ?? input.initialState;
  let policyVersion = carriedState?.policyVersion ?? input.policyVersion;
  let dataVersion = carriedState?.dataVersion ?? input.dataVersion;
  let processedSignalsTotal = carriedState?.processedSignalsTotal ?? 0;
  let duplicateSignalsTotal = carriedState?.duplicateSignalsTotal ?? 0;
  let auditCount = carriedState?.auditCount ?? 0;
  let continueAsNewCount = carriedState?.continueAsNewCount ?? 0;
  let currentRunSignalCount = 0;
  let recentIdempotencyKeys = [...(carriedState?.recentIdempotencyKeys ?? [])];
  let recentTransitions = [...(carriedState?.recentTransitions ?? [])];
  let childWorkflowIds = [...(carriedState?.childWorkflowIds ?? [])];
  let lastEventType: string | null = pendingSignals.at(-1)?.eventType ?? null;
  let lastAuditReason = carriedState?.lastAuditReason ?? null;
  let terminal = false;

  // Queries build state on demand from workflow memory rather than maintaining a separate view model.
  const buildStatus = (): LifecycleWorkflowStatus =>
    lifecycleWorkflowStatusSchema.parse({
      entityId: input.entityId,
      entityType: input.entityType,
      currentState,
      policyVersion,
      dataVersion,
      processedSignalsTotal,
      currentRunSignalCount,
      duplicateSignalsTotal,
      auditCount,
      continueAsNewCount,
      bufferedSignals: pendingSignals.length,
      recentIdempotencyKeys,
      recentTransitions,
      childWorkflowIds,
      lastEventType,
      lastAuditReason,
      terminal,
    });

  setHandler(domainEventSignal, (signal) => {
    // Signals are parsed at the boundary so the workflow state only ever sees typed data.
    pendingSignals.push(domainEventSignalSchema.parse(signal));
  });

  setHandler(lifecycleStatusQuery, () => buildStatus());

  while (true) {
    // `condition` is a durable wait. Temporal can replay this logic without holding a thread open
    // while the workflow is idle.
    await condition(() => pendingSignals.length > 0);

    const nextSignal = pendingSignals.shift();

    if (!nextSignal) {
      continue;
    }

    lastEventType = nextSignal.eventType;

    if (recentIdempotencyKeys.includes(nextSignal.idempotencyKey)) {
      // Workflow-level dedupe guards against repeated signal delivery within the configured window.
      duplicateSignalsTotal += 1;
      auditCount += 1;
      lastAuditReason = `Duplicate signal ignored for ${nextSignal.idempotencyKey}.`;

      await recordAuditEvent({
        entityId: input.entityId,
        entityType: input.entityType,
        eventType: nextSignal.eventType,
        idempotencyKey: nextSignal.idempotencyKey,
        reason: lastAuditReason,
        timestamp: nextSignal.timestamp,
        detail: {
          dedupeWindowSize: input.dedupeWindowSize,
        },
      });
      continue;
    }

    // Fetch the persisted entity snapshot and external context in parallel to minimize real-world
    // latency per event.
    const [snapshot, context] = await Promise.all([
      fetchEntitySnapshot({
        entityId: input.entityId,
        entityType: input.entityType,
        policyId: input.policyId,
        policyVersion,
        dataVersion,
        initialState: currentState,
      }),
      fetchContextualData({
        entityType: input.entityType,
        event: nextSignal,
      }),
    ]);

    const evaluation = await invokePolicyEngine({
      snapshot,
      context,
      event: nextSignal,
      policyId: input.policyId,
      policyVersion,
    });

    // Only now do we count the signal as processed. Duplicate deliveries were handled earlier.
    processedSignalsTotal += 1;
    currentRunSignalCount += 1;
    recentIdempotencyKeys = [...recentIdempotencyKeys, nextSignal.idempotencyKey].slice(
      -input.dedupeWindowSize
    );

    if (evaluation.outcome !== 'transition') {
      // No-match and validation-rejected paths are auditable outcomes, not workflow failures.
      auditCount += 1;
      lastAuditReason =
        evaluation.outcome === 'rejected' ? evaluation.explanation : evaluation.explanation;

      await recordAuditEvent({
        entityId: input.entityId,
        entityType: input.entityType,
        eventType: nextSignal.eventType,
        idempotencyKey: nextSignal.idempotencyKey,
        reason: lastAuditReason,
        timestamp: nextSignal.timestamp,
        detail:
          evaluation.outcome === 'rejected'
            ? { validationReasons: evaluation.validation.reasons }
            : { currentState },
      });
    } else {
      // Successful transitions are applied in an activity so persistence, idempotency, and retries
      // all live in the side-effect layer rather than only in workflow memory.
      const appliedTransition = await applyTransition({
        snapshot,
        evaluation,
        event: nextSignal,
      });

      currentState = appliedTransition.snapshot.state;
      policyVersion = appliedTransition.snapshot.policyVersion;
      dataVersion = appliedTransition.snapshot.dataVersion;
      terminal = appliedTransition.isTerminalState;
      lastAuditReason = null;
      recentTransitions = summarizeTransitionHistory([
        ...recentTransitions,
        {
          entityId: appliedTransition.transitionEvent.entityId,
          previousState: appliedTransition.transitionEvent.previousState,
          newState: appliedTransition.transitionEvent.newState,
          reason: appliedTransition.transitionEvent.reason,
          appliedPolicyVersion: appliedTransition.transitionEvent.appliedPolicyVersion,
          timestamp: appliedTransition.transitionEvent.timestamp,
        },
      ]);

      // Emit a normalized event after the state mutation commits successfully.
      await emitStandardizedEvent({
        entityType: input.entityType,
        transitionEvent: recentTransitions[recentTransitions.length - 1]!,
      });

      if (appliedTransition.sideEffects.length > 0) {
        // Child workflows isolate follow-up work from the long-lived entity workflow. Using
        // `ParentClosePolicy.ABANDON` allows side effects to finish even if the parent continues
        // as new immediately afterward.
        const sideEffectPlan = await coordinateSideEffects({
          entityId: input.entityId,
          entityType: input.entityType,
          transitionEvent: appliedTransition.transitionEvent,
          sideEffects: appliedTransition.sideEffects,
          delayMs: input.sideEffectDelayMs,
        });

        childWorkflowIds = [...childWorkflowIds, sideEffectPlan.childWorkflowId].slice(-10);

        await startChild(sideChainedActionWorkflow, {
          args: [sideEffectPlan],
          workflowId: sideEffectPlan.childWorkflowId,
          parentClosePolicy: ParentClosePolicy.ABANDON,
        });
      }

      if (terminal && input.autoCompleteOnTerminalState) {
        // The default demo behavior is to finish once a terminal state is reached.
        return lifecycleWorkflowOutputSchema.parse({
          ...buildStatus(),
          terminal: true,
          completionReason: `Reached terminal state ${currentState}.`,
        });
      }
    }

    if (currentRunSignalCount >= input.continueAsNewAfterSignals) {
      // Continue-as-new resets workflow history while preserving only the minimum state required to
      // resume listening. This is the Temporal pattern that keeps multi-year workflows healthy.
      log.info('Continuing as new to keep the workflow history bounded.', {
        entityId: input.entityId,
        currentRunSignalCount,
      });

      return continueAsNew<typeof perEntityLifecycleWorkflow>({
        ...input,
        carriedState: {
          currentState,
          policyVersion,
          dataVersion,
          processedSignalsTotal,
          duplicateSignalsTotal,
          auditCount,
          continueAsNewCount: continueAsNewCount + 1,
          recentIdempotencyKeys,
          recentTransitions,
          childWorkflowIds,
          pendingSignals,
          lastAuditReason,
        },
      });
    }
  }
}
