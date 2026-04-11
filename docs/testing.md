# Testing Standards

This repository uses Vitest and `@temporalio/testing` to keep activity and workflow tests fast, deterministic, and close to the implementation.

## Goals

- Validate schema handling at the edges
- Validate workflow orchestration with mocked activities
- Keep tests deterministic and fast enough for every commit
- Maintain at least 80% coverage across measured source files

## Test Layout

```text
src/
└── workflows/
    ├── http/
    │   ├── activities.test.ts
    │   └── workflow.test.ts
    └── examples/
        └── ai-orchestrator/
            ├── activities.test.ts
            └── workflow.test.ts
```

## Activity Tests

Activity tests should:

- call the activity directly
- stub external APIs with `vi.stubGlobal` or dependency mocks
- verify both successful behavior and schema failures

Example:

```ts
vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({
    ok: true,
    status: 200,
    text: async () => 'payload',
    headers: new Headers(),
  }))
);
```

## Workflow Tests

Workflow tests should:

- use `TestWorkflowEnvironment.createTimeSkipping()`
- create a worker with mocked activities
- execute the workflow through the Temporal client
- assert the workflow contract, not internal implementation details

Use `src/testing/temporal.ts` to keep test setup consistent.

## Scenarios To Cover

### Every Workflow

- happy path
- at least one failure path
- validation of important output fields

### Signal / Query Workflows

- signal handling
- query state reporting
- timeout behavior

### Continue-As-New Workflows

- progress carry-forward
- final result after one or more continue-as-new boundaries

### AI Workflows

- tool loop orchestration
- schema validation failures on tool or model output
- retry behavior for transient activity failures
- approval flow via signals

## Coverage And CI

Coverage is enforced in `vitest.config.ts`.

Run locally with:

```bash
pnpm test
```

CI also runs:

```bash
pnpm lint
pnpm typecheck
pnpm build
```

## Replay-Focused Testing

When changing workflow branching logic, message handlers, or long-running state machines:

- add or update a replay-oriented harness
- preserve previously recorded behavior where compatibility matters
- prefer small workflow state objects so replay failures are easier to reason about
