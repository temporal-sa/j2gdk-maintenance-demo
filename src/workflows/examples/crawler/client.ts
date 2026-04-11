import { createTemporalClient } from '../../../lib/temporal/connection.js';
import { getRuntimeConfig } from '../../../lib/temporal/config.js';
import { makeWorkflowId } from '../../../lib/temporal/workflow-ids.js';
import { crawlerWorkflowInputSchema } from './schemas.js';
import { crawlerWorkflow } from './workflow.js';

async function main(): Promise<void> {
  const client = await createTemporalClient();
  const config = getRuntimeConfig();
  const input = crawlerWorkflowInputSchema.parse({
    startUrl: 'https://httpbin.org/links/5/0',
    maxLinks: 5,
  });

  const result = await client.workflow.execute(crawlerWorkflow, {
    args: [input],
    workflowId: makeWorkflowId('crawler'),
    taskQueue: config.temporal.taskQueues.crawler,
  });

  console.info(result);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
