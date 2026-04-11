import { describe, expect, it } from 'vitest';

import { noopActivity } from './activities.js';

describe('noopActivity', () => {
  it('returns a processed message for the requested load unit', async () => {
    const result = await noopActivity({ message: 'ping' });

    expect(result.message).toBe('processed: ping');
    expect(Date.parse(result.processedAt)).not.toBeNaN();
  });
});
