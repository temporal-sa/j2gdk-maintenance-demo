import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Worker, type WorkerOptions } from '@temporalio/worker';

import { getRuntimeConfig } from './config.js';
import { createWorkerConnection } from './connection.js';

type TemplateActivities = NonNullable<WorkerOptions['activities']>;

export interface CreateTemplateWorkerOptions {
  readonly taskQueue: string;
  readonly activities: TemplateActivities;
  readonly maxConcurrentActivityTaskExecutions?: number;
}

const workflowsPath = fileURLToPath(new URL('../../workflows/index.ts', import.meta.url));

export function getWorkflowRuntimeOptions(
  source: NodeJS.ProcessEnv = process.env
): Pick<WorkerOptions, 'workflowBundle' | 'workflowsPath'> {
  const config = getRuntimeConfig(source);

  if (config.nodeEnv === 'production' && existsSync(config.temporal.workflowBundlePath)) {
    return {
      workflowBundle: {
        codePath: config.temporal.workflowBundlePath,
      },
    };
  }

  return { workflowsPath };
}

export async function createTemplateWorker(
  options: CreateTemplateWorkerOptions,
  source: NodeJS.ProcessEnv = process.env
): Promise<Worker> {
  const config = getRuntimeConfig(source);
  const connection = await createWorkerConnection(source);

  return Worker.create({
    connection,
    namespace: config.temporal.namespace,
    taskQueue: options.taskQueue,
    activities: options.activities,
    ...(options.maxConcurrentActivityTaskExecutions === undefined
      ? {}
      : {
          maxConcurrentActivityTaskExecutions: options.maxConcurrentActivityTaskExecutions,
        }),
    ...getWorkflowRuntimeOptions(source),
  });
}
