# Temporal Patterns

These are the repo-level patterns this template expects you to follow.

## Keep Workflows Deterministic

- No `fetch`, SDK clients, random numbers, filesystem access, or wall-clock reads in workflows
- Keep workflow state plain and replay-safe
- Validate workflow input at the boundary, then operate on serializable values

## Put Untrusted AI And Tool Output Behind Activities

- Model calls belong in activities
- Tool calls belong in activities
- Parse model and tool responses with Zod before using them
- Return grounded, typed results back to the workflow

The `ai-orchestrator` example is the reference implementation for this pattern.

## Make Retry Behavior Explicit

- Configure retries in `proxyActivities(...)`
- Use separate retry policies for slow external calls and quick transient failures
- Keep side-effect operations idempotent when retries are enabled

## Model External Coordination With Signals And Queries

- Signals for approval or operator input
- Queries for read-only state inspection
- `condition(...)` with timeouts for bounded waits

This is the preferred pattern for human-in-the-loop workflows.

## Use Continue-As-New For Looping Workloads

- Carry only the minimal progress state into the next run
- Reset workflow history regularly for periodic jobs or fan-out loops
- Keep each execution segment understandable and testable

The load generator example is the reference implementation.

## Prefer Shared Contracts Over Ad Hoc Payloads

- Shared Zod schemas belong in `src/lib/schemas`
- Workflow-local `schemas.ts` re-exports are fine
- Avoid raw `unknown` payloads crossing package boundaries unless they are immediately parsed

## Test The Workflow Contract, Not Just The Code Path

- Activity tests should validate integration behavior and schema handling
- Workflow tests should validate orchestration decisions with mocked activities
- Add replay-oriented tests when changing workflow branching or message-handler behavior
