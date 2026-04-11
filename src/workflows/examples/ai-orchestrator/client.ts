import { createTemporalClient } from '../../../lib/temporal/connection.js';
import { getRuntimeConfig } from '../../../lib/temporal/config.js';
import { makeWorkflowId } from '../../../lib/temporal/workflow-ids.js';
import { aiOrchestratorInputSchema } from './schemas.js';
import { aiOrchestratorWorkflow } from './workflow.js';

async function main(): Promise<void> {
  const client = await createTemporalClient();
  const config = getRuntimeConfig();
  const input = aiOrchestratorInputSchema.parse({
    prompt: 'Explain why Temporal is useful for durable AI agents.',
    requireApproval: false,
  });

  const result = await client.workflow.execute(aiOrchestratorWorkflow, {
    args: [input],
    workflowId: makeWorkflowId('ai-orchestrator'),
    taskQueue: config.temporal.taskQueues.aiOrchestrator,
  });

  console.info(result);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
