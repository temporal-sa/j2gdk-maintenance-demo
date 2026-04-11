import {
  parseLinksActivityInputSchema,
  parseLinksActivityOutputSchema,
  type ParseLinksActivityInput,
  type ParseLinksActivityOutput,
} from './schemas.js';

const hrefPattern = /href=(?:"([^"]+)"|'([^']+)')/gi;

export async function parseLinksFromUrl(
  rawInput: ParseLinksActivityInput
): Promise<ParseLinksActivityOutput> {
  const input = parseLinksActivityInputSchema.parse(rawInput);
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), input.requestTimeoutMs);

  try {
    console.info(`Parsing links from ${input.url}`);
    const response = await fetch(input.url, { signal: controller.signal });

    if (!response.ok) {
      throw new Error(`Unable to crawl ${input.url}: HTTP ${response.status}`);
    }

    const html = await response.text();
    const links = new Set<string>();

    for (const match of html.matchAll(hrefPattern)) {
      const rawHref = match[1] ?? match[2];

      if (!rawHref) {
        continue;
      }

      try {
        const resolved = new URL(rawHref, input.url);

        if (!['http:', 'https:'].includes(resolved.protocol)) {
          continue;
        }

        if (input.sameDomainOnly && resolved.host !== input.rootDomain) {
          continue;
        }

        links.add(resolved.toString());
      } catch {
        // Ignore malformed links returned from crawled pages.
      }
    }

    return parseLinksActivityOutputSchema.parse({
      url: input.url,
      links: [...links].sort(),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Crawl timed out after ${input.requestTimeoutMs}ms`);
    }

    throw error;
  } finally {
    clearTimeout(timeoutHandle);
  }
}
