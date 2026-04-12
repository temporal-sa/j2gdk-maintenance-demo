import { statusEngineActivities } from './activities.js';

import { getRuntimeConfig } from '../../lib/temporal/config.js';
import { createTemplateWorker } from '../../lib/temporal/worker.js';

/**
 * Worker entrypoint for the status-engine starter.
 *
 * The shared `createTemplateWorker` helper hides connection and bundle-loading setup, so this file
 * can stay focused on "which activities belong on this task queue?".
 */
async function main(): Promise<void> {
  const config = getRuntimeConfig();
  const worker = await createTemplateWorker({
    taskQueue: config.temporal.taskQueues.statusEngine,
    activities: statusEngineActivities,
  });

  console.info(
    `Status engine demo worker listening on task queue "${config.temporal.taskQueues.statusEngine}"`
  );
  await worker.run();
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
