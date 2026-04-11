import * as activities from './activities.js';

import { getRuntimeConfig } from '../../lib/temporal/config.js';
import { createTemplateWorker } from '../../lib/temporal/worker.js';

async function main(): Promise<void> {
  const config = getRuntimeConfig();
  const worker = await createTemplateWorker({
    taskQueue: config.temporal.taskQueues.http,
    activities,
  });

  console.info(`HTTP worker listening on task queue "${config.temporal.taskQueues.http}"`);
  await worker.run();
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
