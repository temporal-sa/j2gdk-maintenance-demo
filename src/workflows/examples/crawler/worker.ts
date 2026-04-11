import * as activities from './activities.js';

import { getRuntimeConfig } from '../../../lib/temporal/config.js';
import { createTemplateWorker } from '../../../lib/temporal/worker.js';

async function main(): Promise<void> {
  const config = getRuntimeConfig();
  const worker = await createTemplateWorker({
    taskQueue: config.temporal.taskQueues.crawler,
    activities,
  });

  console.info(`Crawler worker listening on task queue "${config.temporal.taskQueues.crawler}"`);
  await worker.run();
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
