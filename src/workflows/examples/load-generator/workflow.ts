import {
  continueAsNew,
  defineQuery,
  log,
  proxyActivities,
  setHandler,
  sleep,
} from '@temporalio/workflow';

import { fastActivityRetryPolicy } from '../../../lib/temporal/retries.js';
import type * as activities from './activities.js';
import {
  generateLoadWorkflowInputSchema,
  loadGeneratorProgressSchema,
  loadGeneratorWorkflowOutputSchema,
  type GenerateLoadWorkflowInput,
  type LoadGeneratorProgress,
  type LoadGeneratorWorkflowOutput,
} from './schemas.js';

const { noopActivity } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5s',
  retry: fastActivityRetryPolicy,
});

export const loadGeneratorStatusQuery = defineQuery<LoadGeneratorProgress>('loadGeneratorStatus');

export async function loadGeneratorWorkflow(
  rawInput: GenerateLoadWorkflowInput
): Promise<LoadGeneratorWorkflowOutput> {
  const input = generateLoadWorkflowInputSchema.parse(rawInput);
  let progress = loadGeneratorProgressSchema.parse(input.progress);
  let lastBurstSize = 0;

  setHandler(loadGeneratorStatusQuery, () => progress);

  const remainingBursts = input.targetBursts - progress.completedBursts;
  const burstsThisRun = Math.min(input.burstsPerRun, remainingBursts);

  log.info(`Running ${burstsThisRun} burst(s) with ${input.activitiesPerBurst} activities each`);

  for (let burstIndex = 0; burstIndex < burstsThisRun; burstIndex += 1) {
    const burst = await Promise.all(
      Array.from({ length: input.activitiesPerBurst }, (_, index) =>
        noopActivity({
          message: `burst-${progress.completedBursts + 1}-activity-${index + 1}`,
        })
      )
    );

    lastBurstSize = burst.length;
    progress = loadGeneratorProgressSchema.parse({
      completedBursts: progress.completedBursts + 1,
      totalActivitiesExecuted: progress.totalActivitiesExecuted + input.activitiesPerBurst,
    });

    if (progress.completedBursts < input.targetBursts) {
      await sleep(`${input.burstIntervalMs}ms`);
    }
  }

  if (progress.completedBursts < input.targetBursts) {
    return continueAsNew<typeof loadGeneratorWorkflow>({
      ...input,
      progress,
    });
  }

  return loadGeneratorWorkflowOutputSchema.parse({
    completedBursts: progress.completedBursts,
    totalActivitiesExecuted: progress.totalActivitiesExecuted,
    lastBurstSize,
  });
}
