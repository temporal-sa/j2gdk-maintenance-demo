# Status Engine Demo

This example turns the configurable status engine specification into a runnable Temporal starter for teams that are new to long-lived workflows.

For a Rivian-specific assessment against Emilio Martinez-Cordero's April 10, 2026 email, read [Status Engine Rivian Readout](./status-engine-rivian-readout.md). That document is the customer-facing fit assessment; this page stays focused on the generic starter and local demo flow.

## What The Demo Covers

- A long-lived `perEntityLifecycleWorkflow` that waits on domain signals for the lifetime of a Work Order or Service Request.
- A short-lived `policyDrivenOrchestrationWorkflow` for stateless evaluation and simulation.
- A `sideChainedActionWorkflow` child workflow launched with `ParentClosePolicy.ABANDON`.
- A `versionMigrationWorkflow` that demonstrates a two-step migration plus Saga-style compensation.
- JSON policy definitions with a safe starter condition model based on named predicates instead of arbitrary expression evaluation.

## Architecture

```mermaid
graph TD
    A[Domain Event Source] -->|External Aggregation| B(PerEntityLifecycleWorkflow)
    B --> C{Signal Deduplication & Rate Limiting}
    C -->|Valid Signal| D[FetchEntitySnapshotsActivity]
    C -->|Valid Signal| E[FetchContextualDataActivity]
    D --> F[InvokePolicyEngineActivity]
    E --> F
    F --> G[StatusEngine]
    F --> H[ValidationEngine]
    F --> I{Transition Valid?}
    I -->|Yes| J[ApplyTransitionsActivity]
    J --> K[EmitStandardizedEventsActivity]
    K --> L[CoordinateSideEffectsActivity / Child Workflows]
    I -->|No| M[Record Audit Event]
```

## Local Walkthrough

Start Temporal locally:

```bash
temporal server start-dev
```

Start the worker in one terminal:

```bash
pnpm worker:status-engine
```

Run the guided demo in another:

```bash
pnpm workflow:status-engine
```

The guided run walks through:

1. A valid transition from `requested` to `ready-for-dispatch`
2. A duplicate signal that is safely ignored
3. A validation rejection that writes an audit record instead of failing the workflow
4. A successful dispatch transition that launches side-effect child workflows
5. A forced continue-as-new rollover
6. A terminal completion transition
7. A short-lived policy simulation
8. A migration success case and a compensated migration failure

## Why Temporal Adds Value Here

### Workflow vs Activity Responsibilities

- Workflows own the durable lifecycle, signal handling, dedupe memory, queries, and continue-as-new boundaries.
- Activities own side effects: fetching snapshots, loading context, evaluating policies, persisting transitions, emitting events, and running migration steps.
- Child workflows isolate side-effect chains from the parent lifecycle so they can keep running even when the parent continues as new.

### Starter-Friendly Safety Seams

- Policy JSON uses named `conditions` such as `inventory-or-priority` and `has-assignee`.
- The `StatusEngine` resolves those names through a registry in `engines.ts`.
- The `ValidationEngine` is separate from the status engine so hard business constraints can veto a transition without changing policy matching behavior.
- The translation layer in `translation.ts` handles policy/data version changes independently from worker code rollout.

## Adding A Policy Definition

1. Add a JSON file under `src/workflows/status-engine/policies/`.
2. Register it in `policy-registry.ts`.
3. Add any new named conditions to `engines.ts`.
4. Add or update migration translations in `translation.ts` if the policy changes state names across versions.
5. Add activity and workflow tests before using the policy in the guided client.

The example intentionally avoids arbitrary expression execution inside policy JSON. Named predicates are the safer starter pattern for a new team because they keep policy authoring flexible while leaving observability, testing, and rollout control in code.

## Worker Versioning Rollout

This repo documents the operational model for Worker Versioning, but it does not implement Temporal Worker Versioning APIs end to end in the demo worker. That is separate from the policy and data versioning shown elsewhere in this example: Worker Versioning controls which worker build executes a workflow task, while policy/data versioning controls how a business entity is evaluated or translated.

If a team adopts Worker Versioning for this demo shape, the rollout model should be:

1. Build a new worker artifact and assign it a unique Build ID or deployment version identifier.
2. Start the new worker instances on the same task queue with versioning enabled for that Build ID.
3. Register or promote the new version for the task queue through Temporal’s Worker Versioning control plane so new executions are routed to it.
4. Leave the prior worker version running until metrics and visibility confirm that its open workflows have either completed or continued as new onto the newer version.
5. Only then retire the older worker version.

Retirement rule: do not decommission an older worker version until there are zero open workflows still pinned or assigned to it.

Useful references:

- Temporal Worker Versioning overview: https://docs.temporal.io/worker-versioning
- Temporal TypeScript API reference: https://typescript.temporal.io/

## Simulation Namespaces

Use a separate namespace for policy simulation or copied-production-data rehearsals:

```bash
TEMPORAL_NAMESPACE=status-engine-sim pnpm worker:status-engine
TEMPORAL_NAMESPACE=status-engine-sim pnpm workflow:status-engine
```

The short-lived `policyDrivenOrchestrationWorkflow` is the simplest way to simulate policy changes without standing up a 5-year lifecycle workflow for every trial input.

## Runbooks

### Continue-As-New Failure

1. Check worker logs for the last successful transition and the carry-forward payload.
2. Query the workflow status to confirm the last durable state and buffered signal count.
3. Verify that child workflows were started with `ParentClosePolicy.ABANDON`; they should continue independently.
4. Restart the worker on the same task queue once the failure cause is fixed.

### Signal Rate Or Duplicate Breach

1. Check `duplicateSignalsTotal`, `processedSignalsTotal`, and audit records through `lifecycleStatusQuery`.
2. Confirm the upstream aggregator is enforcing dedupe on `idempotencyKey`.
3. If traffic is sustained above the safe rate, widen aggregation upstream rather than pushing more signal volume into the workflow.

### Safe Policy Update

1. Add the new JSON file and tests first.
2. Run the policy through the simulation namespace.
3. If state names or data versions change, add a migration translation before rollout.
4. Roll out the worker version and keep the prior worker active until the old executions drain.
