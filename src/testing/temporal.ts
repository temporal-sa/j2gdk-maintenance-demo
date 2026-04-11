import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import type { Client } from '@temporalio/client';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker, type WorkerOptions } from '@temporalio/worker';

const workflowsPath = fileURLToPath(new URL('../workflows/index.ts', import.meta.url));

export function makeTestTaskQueue(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

export async function createTimeSkippingTestEnvironment(): Promise<TestWorkflowEnvironment> {
  return TestWorkflowEnvironment.createTimeSkipping();
}

export async function replayWorkflowHistory(history: unknown, workflowId?: string): Promise<void> {
  await Worker.runReplayHistory({ workflowsPath }, history, workflowId);
}

export async function runWithTestWorker<Result>({
  testEnv,
  taskQueue,
  activities,
  run,
}: {
  readonly testEnv: TestWorkflowEnvironment;
  readonly taskQueue: string;
  readonly activities: NonNullable<WorkerOptions['activities']>;
  readonly run: (client: Client) => Promise<Result>;
}): Promise<Result> {
  const worker = await Worker.create({
    connection: testEnv.nativeConnection,
    taskQueue,
    workflowsPath,
    activities,
  });

  return worker.runUntil(run(testEnv.client));
}
