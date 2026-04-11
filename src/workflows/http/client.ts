import { createTemporalClient } from '../../lib/temporal/connection.js';
import { getRuntimeConfig } from '../../lib/temporal/config.js';
import { makeWorkflowId } from '../../lib/temporal/workflow-ids.js';
import { httpWorkflowInputSchema } from './schemas.js';
import { httpWorkflow } from './workflow.js';

async function main(): Promise<void> {
  const client = await createTemporalClient();
  const config = getRuntimeConfig();
  const input = httpWorkflowInputSchema.parse({
    url: 'https://httpbin.org/anything/http-workflow',
  });

  const result = await client.workflow.execute(httpWorkflow, {
    args: [input],
    workflowId: makeWorkflowId('http'),
    taskQueue: config.temporal.taskQueues.http,
  });

  console.info(result);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
