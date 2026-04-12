# Rivian Status Engine Readout

## Current Problem Statement

Rivian's email describes a familiar transition problem:

- lifecycle rules are hard-coded in service-specific state machines and listeners
- status revamp work is still mostly code-centric rather than policy-driven
- downstream behavior and observability are fragmented
- the team already sees the need for policy entities, translation layers, higher-order lifecycle events, and incremental migration

This demo is not meant to provide an out of the box solution for the whole program today. Instead, it showcases demonstrates specific Temporal patterns to facilitate grounded discussion and support progression in that direction.

## Desired Target Architecture

The target architecture in the email has five main elements

- a central configurable status engine with policy-defined transitions
- a separate validation layer for non-negotiable business constraints
- versioned policy and translation semantics
- an orchestration layer that coordinates reads, writes, side effects, and migrations
- simulation and rollout controls that let teams test and promote changes safely

The temporal workflows in this repo represent that architecture at starter level, but only some parts are production-shaped today.

## Where Temporal Helps In This Demo

- Durable per-entity workflows make long-lived lifecycle coordination concrete without keeping application threads open.
- Signals and queries provide a clean model for domain events coming in and explainable current state coming out.
- Activities isolate database reads, context hydration, event emission, and migration steps from deterministic workflow code.
- Child workflows show how side-chained actions can run independently from the main lifecycle.
- Continue-as-new demonstrates how a multi-year entity workflow can stay healthy as event history grows.

## Coverage Matrix

| Email theme                              | Status            | Current demo shows                                                                                                               | Next step                                                                                             |
| ---------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Policy-driven orchestration              | Covered           | A stateless policy evaluator is invoked from workflow-managed orchestration after snapshot and context hydration.                | Enrich policy metadata so promotion state and compatibility rules are data, not only code comments.   |
| Per-entity lifecycle workflows           | Covered           | A long-lived workflow receives signals, dedupes by idempotency key, evaluates transitions, records audits, and continues as new. | Add more entity-specific event examples for Work Orders and Service Requests.                         |
| Parallel eligibility evaluation          | Covered           | Snapshot fetch and contextual hydration run in parallel before policy evaluation.                                                | Replace payload-derived demo context with realistic multi-service fetch adapters.                     |
| Versioned migrations and translation     | Partially Covered | The demo includes a translation layer and a saga-style migration workflow with compensation.                                     | Add richer version semantics such as draft, active, deprecated, rollback, and compatibility metadata. |
| Side-chained child workflows             | Covered           | Transition-triggered side effects run in child workflows with `ParentClosePolicy.ABANDON`.                                       | Add a few realistic downstream action examples and result summaries.                                  |
| Simulation environments                  | Partially Covered | The short-lived evaluation workflow and namespace guidance show the basic simulation shape.                                      | Add sampled-input batch runs and aggregate outcome reporting for promotion decisions.                 |
| Blue/green rollout and Worker Versioning | Not Implemented   | The repo documents an operational rollout model only; it does not wire Temporal Worker Versioning APIs into the demo.            | Add a concrete versioned deployment example if rollout mechanics become a central proof point.        |

## Worker Versioning Versus Policy Versioning

- Worker Versioning is a Temporal runtime concern. It controls which worker build picks up workflow tasks.
- Policy versioning is a business-rules concern. It controls which policy definition is used to evaluate or migrate an entity.
- Data versioning is a persistence concern. It controls how entity state is stored and translated across model changes.

The current demo shows policy and data versioning in code. It only documents Worker Versioning operationally. It is not an end-to-end Worker Versioning implementation.

## Concrete Patterns Demonstrated

- Keep the status engine itself stateless and declarative, and let Temporal own orchestration.
- Use one long-lived workflow per Work Order or Service Request when durable event coordination is the problem.
- Use a short-lived orchestration workflow for dry runs, simulations, and one-shot policy evaluation.
- Spawn child workflows for side-chained actions that should survive parent continue-as-new boundaries.
- Use saga-style workflows for migrations when a policy change requires multi-step state reshaping and compensation.

## Use This Demo For...

- Explaining how Temporal adds value on top of a configurable status engine.
- As a concrete starter implementation for signals, queries, activities, child workflows, and continue-as-new.

## Recommended Next Steps

To move closer to the email's target architecture, the next contract changes should be:

- `StandardizedTransitionEvent` should include `policyId`, `policyVersion`, and a stable `reasonCode`.
- Policy definitions should gain lifecycle metadata such as `draft`, `active`, `deprecated`, plus compatibility and migration hints.
- Simulation outputs should include aggregate summaries and comparisons, not only single-run evaluation details.

## Prioritized Follow-Up Roadmap

1. Enrich transition events and audit payloads so downstream consumers can see why a transition occurred.
2. Externalize more validation and policy metadata so the engine is less code-defined.
3. Add sample-data simulation runs with aggregate outcome summaries for policy review.
4. Demonstrate rollout and Worker Versioning more concretely if deployment safety is a key buyer concern.
5. Replace the in-memory demo adapters with realistic storage, event, and service integration seams.
