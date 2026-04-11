# Write A New Workflow

Use the existing packages as templates, especially `src/workflows/http` and `src/workflows/examples/ai-orchestrator`.

## Recommended File Layout

```text
src/workflows/<name>/
├── activities.ts
├── activities.test.ts
├── client.ts
├── schemas.ts
├── worker.ts
├── workflow.ts
└── workflow.test.ts
```

## Build Sequence

1. Add or reuse shared Zod schemas in `src/lib/schemas/`
2. Re-export the relevant schemas from local `schemas.ts`
3. Implement side-effectful code in `activities.ts`
4. Implement orchestration in `workflow.ts`
5. Export the workflow from `src/workflows/index.ts`
6. Add `worker.ts` and `client.ts` entrypoints
7. Add activity tests and time-skipping workflow tests

## Workflow Rules

- Keep workflows deterministic
- Use `proxyActivities(...)` with explicit timeouts
- Use signals and queries when external coordination is needed
- Use continue-as-new for long-running loops
- Keep workflow state serializable and easy to inspect

## Minimal Example

```ts
import { proxyActivities } from '@temporalio/workflow';

import type * as activities from './activities.js';
import { myWorkflowInputSchema } from './schemas.js';

const { myActivity } = proxyActivities<typeof activities>({
  startToCloseTimeout: '30s',
});

export async function myWorkflow(rawInput: unknown) {
  const input = myWorkflowInputSchema.parse(rawInput);
  return myActivity(input);
}
```

## Testing Checklist

- activity happy path
- activity validation failure
- workflow happy path
- one workflow failure path
- signals, queries, retries, or continue-as-new when the workflow uses them
