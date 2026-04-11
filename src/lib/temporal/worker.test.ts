import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { afterEach, describe, expect, it } from 'vitest';

import { getWorkflowRuntimeOptions } from './worker.js';

describe('getWorkflowRuntimeOptions', () => {
  const tempDirectories: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
    );
  });

  it('returns workflowsPath in development mode', () => {
    const options = getWorkflowRuntimeOptions({
      NODE_ENV: 'development',
    });

    expect('workflowsPath' in options).toBe(true);
    expect('workflowBundle' in options).toBe(false);
  });

  it('returns workflowBundle in production when the bundle exists', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'temporal-template-'));
    const bundlePath = join(directory, 'workflow-bundle.js');
    tempDirectories.push(directory);
    await writeFile(bundlePath, 'export const noop = true;', 'utf8');

    const options = getWorkflowRuntimeOptions({
      NODE_ENV: 'production',
      WORKFLOW_BUNDLE_PATH: bundlePath,
    });

    expect(options).toEqual({
      workflowBundle: {
        codePath: bundlePath,
      },
    });
  });
});
