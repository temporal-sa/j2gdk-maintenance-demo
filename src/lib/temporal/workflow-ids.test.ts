import { describe, expect, it } from 'vitest';

import { makeWorkflowId } from './workflow-ids.js';

describe('makeWorkflowId', () => {
  it('prefixes IDs with the requested workflow name', () => {
    const workflowId = makeWorkflowId('http');

    expect(workflowId.startsWith('http-')).toBe(true);
    expect(workflowId.length).toBeGreaterThan('http-'.length);
  });
});
