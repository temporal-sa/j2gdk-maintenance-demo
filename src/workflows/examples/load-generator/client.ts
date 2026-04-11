import { createTemporalClient } from '../../../lib/temporal/connection.js';
import { getRuntimeConfig } from '../../../lib/temporal/config.js';
import { makeWorkflowId } from '../../../lib/temporal/workflow-ids.js';
import { generateLoadWorkflowInputSchema } from './schemas.js';
import { loadGeneratorWorkflow } from './workflow.js';

async function main(): Promise<void> {
  const client = await createTemporalClient();
  const config = getRuntimeConfig();
  const input = generateLoadWorkflowInputSchema.parse({
    activitiesPerBurst: 5,
    targetBursts: 3,
    burstsPerRun: 2,
    burstIntervalMs: 1_000,
  });

  const result = await client.workflow.execute(loadGeneratorWorkflow, {
    args: [input],
    workflowId: makeWorkflowId('load-generator'),
    taskQueue: config.temporal.taskQueues.loadGenerator,
  });

  console.info(result);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
