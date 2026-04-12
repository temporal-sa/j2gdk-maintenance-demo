# Temporal Primitives

This template uses the Temporal TypeScript SDK directly rather than wrapper classes or decorators. These are the core primitives you will use most often.

## Workflow

Workflows orchestrate durable state transitions.

- Import workflow APIs from `@temporalio/workflow`
- Keep workflow code deterministic
- Use workflows for orchestration, branching, retries, waiting, and state transitions
- Export workflows as plain async functions

## Activity

Activities perform side effects.

- Import activity helpers from `@temporalio/activity`
- Put HTTP calls, provider SDKs, storage access, and clocks here
- Keep payloads schema-validated with Zod
- Register activities on workers as plain function exports

## Worker

Workers host workflows and activities on a task queue.

- Use `Worker.create(...)`
- In this repo, prefer `createTemplateWorker(...)` from `src/lib/temporal/worker.ts`
- During local development the worker loads workflow source via `workflowsPath`
- In production the worker can load `dist/workflow-bundle.js`

## Signal

Signals push data into a running workflow asynchronously.

- Define them with `defineSignal(...)`
- Handle them with `setHandler(...)`
- Use them for approval, operator input, or external process coordination

The status-engine workflow uses signals to accept external domain events without polling.

## Query

Queries read workflow state without mutating it.

- Define them with `defineQuery(...)`
- Use them for status pages, debugging, or progress reporting
- Return simple serializable objects

The status-engine workflow exposes a query for durable lifecycle state inspection.

## Timer

Timers durably suspend a workflow without keeping a thread alive.

- Use `sleep(...)` for delays and pacing
- Use `condition(...)` with a timeout when waiting for signals

## Continue-As-New

Use continue-as-new to cap workflow history size for looping workloads.

- Carry forward only the minimal state required for the next run
- Prefer explicit progress objects over hidden mutable state

The status-engine workflow demonstrates this pattern for long-running entity lifecycles.

## Retry Policies

Activities should use explicit retry policies.

- Keep retries close to the workflow with `proxyActivities(...)`
- Make side effects idempotent where possible
- Treat validation failures as immediate failures rather than retry loops
