import { log, proxyActivities } from '@temporalio/workflow';

import { defaultActivityRetryPolicy } from '../../../lib/temporal/retries.js';
import type * as activities from './activities.js';
import {
  crawlerWorkflowInputSchema,
  crawlerWorkflowOutputSchema,
  type CrawlerWorkflowInput,
  type CrawlerWorkflowOutput,
} from './schemas.js';

const { parseLinksFromUrl } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  retry: defaultActivityRetryPolicy,
});

export async function crawlerWorkflow(
  rawInput: CrawlerWorkflowInput
): Promise<CrawlerWorkflowOutput> {
  const input = crawlerWorkflowInputSchema.parse(rawInput);
  const rootDomain = new URL(input.startUrl).host;
  const crawled = new Set<string>();
  const discoveredLinks = new Set<string>();
  const discoveredDomains = new Set<string>();
  const queued = new Set<string>([input.startUrl]);
  const queue = [input.startUrl];

  log.info(`Starting crawler workflow from ${input.startUrl} with max ${input.maxLinks} pages`);

  while (queue.length > 0 && crawled.size < input.maxLinks) {
    const batchSize = Math.min(queue.length, input.maxLinks - crawled.size, 5);
    const batch = queue.splice(0, batchSize);

    for (const url of batch) {
      queued.delete(url);
      crawled.add(url);
    }

    const results = await Promise.all(
      batch.map((url) =>
        parseLinksFromUrl({
          url,
          rootDomain,
          sameDomainOnly: input.sameDomainOnly,
          requestTimeoutMs: input.requestTimeoutMs,
        })
      )
    );

    for (const result of results) {
      for (const link of result.links) {
        discoveredLinks.add(link);
        discoveredDomains.add(new URL(link).host);

        if (
          !crawled.has(link) &&
          !queued.has(link) &&
          crawled.size + queue.length < input.maxLinks
        ) {
          queue.push(link);
          queued.add(link);
        }
      }
    }
  }

  return crawlerWorkflowOutputSchema.parse({
    totalLinksCrawled: crawled.size,
    linksDiscovered: [...discoveredLinks].sort(),
    domainsDiscovered: [...discoveredDomains].sort(),
  });
}
