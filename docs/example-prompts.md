# Example Prompts

Use these prompts with your coding agent of choice when extending this TypeScript template.

## Add A New Workflow Package

```text
Create a new Temporal workflow package in this repository using TypeScript. Follow the existing project conventions:

- keep runtime schemas in Zod
- keep external I/O in activities only
- export the workflow from src/workflows/index.ts
- add a worker.ts and client.ts entrypoint
- add activity tests and time-skipping workflow tests with Vitest
- use explicit activity timeouts and retry policies
```

## Build A Signal-Driven Approval Flow

```text
Create a new Temporal workflow in TypeScript for document approvals. The workflow should:

- accept a single Zod-validated input object
- call one validation activity
- wait for an approval signal with a timeout
- expose a query that reports the current state
- call one fulfillment activity after approval
- include Vitest workflow tests using TestWorkflowEnvironment.createTimeSkipping()
```

## Build A Durable AI Workflow

```text
Create a new durable AI workflow in TypeScript that follows the ai-orchestrator example in this repo:

- keep the workflow deterministic
- put all model and tool calls in activities
- use Zod schemas for planner and tool payloads
- support a human approval signal before final delivery
- include tests for tool retries, schema failures, and approval handling
```
