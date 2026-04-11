import type { TestWorkflowEnvironment } from '@temporalio/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createTimeSkippingTestEnvironment,
  makeTestTaskQueue,
  runWithTestWorker,
} from '../../../testing/temporal.js';
import { loadGeneratorWorkflow } from './workflow.js';

describe('loadGeneratorWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await createTimeSkippingTestEnvironment();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });

  it('fans out activities and continues-as-new until the target burst count is reached', async () => {
    const taskQueue = makeTestTaskQueue('load-generator');

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        noopActivity: async ({ message }: { readonly message: string }) => ({
          message: `processed: ${message}`,
          processedAt: '2026-01-01T00:00:00.000Z',
        }),
      },
      run: (client) =>
        client.workflow.execute(loadGeneratorWorkflow, {
          args: [
            {
              activitiesPerBurst: 2,
              targetBursts: 3,
              burstsPerRun: 1,
              burstIntervalMs: 1,
            },
          ],
          workflowId: 'load-generator-continue-as-new-test',
          taskQueue,
        }),
    });

    expect(result).toEqual({
      completedBursts: 3,
      totalActivitiesExecuted: 6,
      lastBurstSize: 2,
    });
  });

  it('can be cancelled while waiting between bursts', async () => {
    const taskQueue = makeTestTaskQueue('load-generator-cancel');

    await expect(
      runWithTestWorker({
        testEnv,
        taskQueue,
        activities: {
          noopActivity: async ({ message }: { readonly message: string }) => ({
            message: `processed: ${message}`,
            processedAt: '2026-01-01T00:00:00.000Z',
          }),
        },
        run: async (client) => {
          const handle = await client.workflow.start(loadGeneratorWorkflow, {
            args: [
              {
                activitiesPerBurst: 1,
                targetBursts: 10,
                burstsPerRun: 10,
                burstIntervalMs: 60_000,
              },
            ],
            workflowId: 'load-generator-cancel-test',
            taskQueue,
          });

          await testEnv.sleep(1);
          await handle.cancel();
          return handle.result();
        },
      })
    ).rejects.toThrow();
  });
});
