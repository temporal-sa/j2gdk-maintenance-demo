import type { TestWorkflowEnvironment } from '@temporalio/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { httpWorkflow } from './workflow.js';
import {
  createTimeSkippingTestEnvironment,
  makeTestTaskQueue,
  replayWorkflowHistory,
  runWithTestWorker,
} from '../../testing/temporal.js';

describe('httpWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await createTimeSkippingTestEnvironment();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });

  it('returns a durable HTTP response payload from the mocked activity', async () => {
    const taskQueue = makeTestTaskQueue('http');

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        fetchUrl: async () => ({
          responseText: 'mocked response',
          statusCode: 200,
          contentType: 'application/json',
        }),
      },
      run: (client) =>
        client.workflow.execute(httpWorkflow, {
          args: [{ url: 'https://example.com', timeoutMs: 1000 }],
          workflowId: 'http-workflow-test',
          taskQueue,
        }),
    });

    expect(result).toEqual({
      url: 'https://example.com',
      responseText: 'mocked response',
      statusCode: 200,
      contentType: 'application/json',
    });
  });

  it('surfaces upstream failures from the activity layer', async () => {
    const taskQueue = makeTestTaskQueue('http-error');

    await expect(
      runWithTestWorker({
        testEnv,
        taskQueue,
        activities: {
          fetchUrl: async () => {
            throw new Error('upstream unavailable');
          },
        },
        run: (client) =>
          client.workflow.execute(httpWorkflow, {
            args: [{ url: 'https://example.com', timeoutMs: 1000 }],
            workflowId: 'http-workflow-failure-test',
            taskQueue,
          }),
      })
    ).rejects.toThrow('Workflow execution failed');
  });

  it('replays a completed history against the current workflow code', async () => {
    const taskQueue = makeTestTaskQueue('http-replay');
    const workflowId = 'http-workflow-replay-test';

    const history = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        fetchUrl: async () => ({
          responseText: 'replayable response',
          statusCode: 200,
          contentType: 'text/plain',
        }),
      },
      run: async (client) => {
        const handle = await client.workflow.start(httpWorkflow, {
          args: [{ url: 'https://example.com/replay', timeoutMs: 1000 }],
          workflowId,
          taskQueue,
        });

        await handle.result();
        return handle.fetchHistory();
      },
    });

    await expect(replayWorkflowHistory(history, workflowId)).resolves.toBeUndefined();
  });
});
