import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseLinksFromUrl } from './activities.js';

describe('parseLinksFromUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes, filters, and de-duplicates discovered links', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          `
            <a href="/docs">Docs</a>
            <a href="https://example.com/docs">Duplicate Docs</a>
            <a href="https://other.dev/blog">Off domain</a>
            <a href="mailto:hello@example.com">Ignore</a>
          `,
        headers: new Headers(),
      }))
    );

    await expect(
      parseLinksFromUrl({
        url: 'https://example.com',
        rootDomain: 'example.com',
        sameDomainOnly: true,
        requestTimeoutMs: 500,
      })
    ).resolves.toEqual({
      url: 'https://example.com',
      links: ['https://example.com/docs'],
    });
  });

  it('ignores malformed, off-domain, and non-http links', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          `
            <a href="javascript:void(0)">Ignore JS</a>
            <a href="http://[::1">Malformed</a>
            <a href="https://example.com/valid">Keep</a>
            <a href="https://other.dev/blog">Off domain</a>
          `,
        headers: new Headers(),
      }))
    );

    await expect(
      parseLinksFromUrl({
        url: 'https://example.com',
        rootDomain: 'example.com',
        sameDomainOnly: true,
        requestTimeoutMs: 500,
      })
    ).resolves.toEqual({
      url: 'https://example.com',
      links: ['https://example.com/valid'],
    });
  });

  it('surfaces non-2xx crawl failures with context', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 502,
        text: async () => 'bad gateway',
        headers: new Headers(),
      }))
    );

    await expect(
      parseLinksFromUrl({
        url: 'https://example.com/down',
        rootDomain: 'example.com',
        sameDomainOnly: true,
        requestTimeoutMs: 500,
      })
    ).rejects.toThrow('Unable to crawl https://example.com/down: HTTP 502');
  });

  it('maps aborted crawls to a timeout error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      })
    );

    await expect(
      parseLinksFromUrl({
        url: 'https://example.com/slow',
        rootDomain: 'example.com',
        sameDomainOnly: true,
        requestTimeoutMs: 5,
      })
    ).rejects.toThrow('Crawl timed out after 5ms');
  });
});
