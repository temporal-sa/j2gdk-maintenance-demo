import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundleWorkflowCode } from '@temporalio/worker';

function resolveWorkflowsPath(): string {
  const tsWorkflowsPath = fileURLToPath(new URL('../workflows/index.ts', import.meta.url));

  if (existsSync(tsWorkflowsPath)) {
    return tsWorkflowsPath;
  }

  const jsWorkflowsPath = fileURLToPath(new URL('../workflows/index.js', import.meta.url));

  if (existsSync(jsWorkflowsPath)) {
    return jsWorkflowsPath;
  }

  throw new Error('Unable to locate the workflow entrypoint for bundling.');
}

async function main(): Promise<void> {
  const workflowsPath = resolveWorkflowsPath();
  const bundlePath = fileURLToPath(new URL('../../dist/workflow-bundle.js', import.meta.url));

  const { code } = await bundleWorkflowCode({ workflowsPath });

  await mkdir(dirname(bundlePath), { recursive: true });
  await writeFile(bundlePath, code, 'utf8');
  console.info(`Workflow bundle written to ${bundlePath}`);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
