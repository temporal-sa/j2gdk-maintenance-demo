import type { TestWorkflowEnvironment } from '@temporalio/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createTimeSkippingTestEnvironment,
  makeTestTaskQueue,
  runWithTestWorker,
} from '../../../testing/temporal.js';
import { crawlerWorkflow } from './workflow.js';

describe('crawlerWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await createTimeSkippingTestEnvironment();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });

  it('deduplicates discovered links and returns sorted output', async () => {
    const taskQueue = makeTestTaskQueue('crawler');
    const crawlGraph = new Map<string, string[]>([
      ['https://example.com', ['https://example.com/docs', 'https://example.com/blog']],
      ['https://example.com/blog', ['https://example.com/docs', 'https://example.com/about']],
      ['https://example.com/docs', []],
      ['https://example.com/about', []],
    ]);

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        parseLinksFromUrl: async ({ url }: { readonly url: string }) => ({
          url,
          links: crawlGraph.get(url) ?? [],
        }),
      },
      run: (client) =>
        client.workflow.execute(crawlerWorkflow, {
          args: [
            {
              startUrl: 'https://example.com',
              maxLinks: 4,
              sameDomainOnly: true,
              requestTimeoutMs: 500,
            },
          ],
          workflowId: 'crawler-workflow-test',
          taskQueue,
        }),
    });

    expect(result).toEqual({
      totalLinksCrawled: 4,
      linksDiscovered: [
        'https://example.com/about',
        'https://example.com/blog',
        'https://example.com/docs',
      ],
      domainsDiscovered: ['example.com'],
    });
  });

  it('stops crawling once the requested limit is reached', async () => {
    const taskQueue = makeTestTaskQueue('crawler-limit');
    let activityCalls = 0;

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        parseLinksFromUrl: async ({ url }: { readonly url: string }) => {
          activityCalls += 1;
          return {
            url,
            links: [`${url}/a`, `${url}/b`, `${url}/c`],
          };
        },
      },
      run: (client) =>
        client.workflow.execute(crawlerWorkflow, {
          args: [
            {
              startUrl: 'https://limit.example',
              maxLinks: 2,
              sameDomainOnly: true,
              requestTimeoutMs: 500,
            },
          ],
          workflowId: 'crawler-limit-test',
          taskQueue,
        }),
    });

    expect(activityCalls).toBe(2);
    expect(result.totalLinksCrawled).toBe(2);
    expect(result.linksDiscovered).toEqual([
      'https://limit.example/a',
      'https://limit.example/a/a',
      'https://limit.example/a/b',
      'https://limit.example/a/c',
      'https://limit.example/b',
      'https://limit.example/c',
    ]);
  });
});
