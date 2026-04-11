import { log, proxyActivities } from '@temporalio/workflow';

import { defaultActivityRetryPolicy } from '../../lib/temporal/retries.js';
import type * as activities from './activities.js';
import {
  httpWorkflowInputSchema,
  httpWorkflowOutputSchema,
  type HttpWorkflowInput,
  type HttpWorkflowOutput,
} from './schemas.js';

const { fetchUrl } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  retry: defaultActivityRetryPolicy,
});

export async function httpWorkflow(rawInput: HttpWorkflowInput): Promise<HttpWorkflowOutput> {
  const input = httpWorkflowInputSchema.parse(rawInput);

  log.info(`Starting HTTP workflow for ${input.url}`);

  const activityResult = await fetchUrl(input);

  return httpWorkflowOutputSchema.parse({
    url: input.url,
    ...activityResult,
  });
}
