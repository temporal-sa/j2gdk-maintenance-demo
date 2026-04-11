import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchUrl } from './activities.js';

describe('fetchUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the response body and metadata for a successful request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => 'hello from temporal',
        headers: new Headers({ 'content-type': 'text/plain' }),
      }))
    );

    await expect(fetchUrl({ url: 'https://example.com', timeoutMs: 500 })).resolves.toEqual({
      responseText: 'hello from temporal',
      statusCode: 200,
      contentType: 'text/plain',
    });
  });

  it('rejects invalid URLs before any network call runs', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchUrl({ url: 'not-a-url', timeoutMs: 500 })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces non-2xx responses with the upstream status code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        text: async () => 'service unavailable',
        headers: new Headers({ 'content-type': 'text/plain' }),
      }))
    );

    await expect(fetchUrl({ url: 'https://example.com/outage', timeoutMs: 500 })).rejects.toThrow(
      'HTTP request failed with status 503'
    );
  });

  it('maps aborted requests to a timeout error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      })
    );

    await expect(fetchUrl({ url: 'https://example.com/slow', timeoutMs: 5 })).rejects.toThrow(
      'HTTP request timed out after 5ms'
    );
  });
});
