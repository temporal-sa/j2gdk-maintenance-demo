# Temporal Status Engine Demo

This repository is a TypeScript Temporal project centered on a configurable status-engine demo. It shows how to model long-lived entity lifecycles, policy-driven transition evaluation, side-chained child workflows, and versioned migrations using Temporal.

The repo also includes the shared runtime pieces around that demo: Temporal connection helpers, worker setup, workflow bundling, Zod-validated contracts, and time-skipping tests.

## What This Repo Contains

- A `status-engine` workflow package for lifecycle orchestration
- Shared Temporal runtime helpers under `src/lib/temporal`
- Shared Zod schemas under `src/lib/schemas`
- Test helpers for Temporal workflow tests under `src/testing`
- Documentation for the demo, Temporal concepts, and workflow authoring

## Status Engine Demo

The status-engine package demonstrates:

- a long-lived per-entity lifecycle workflow driven by signals
- a short-lived policy evaluation workflow for simulation and dry-run style execution
- child workflows for side-chained actions
- continue-as-new for history management
- a translation and compensation flow for policy/data version migration

The core implementation lives in `src/workflows/status-engine/`.

## Quick Start

### Prerequisites

- Node 24 preferred
- `corepack`
- Temporal CLI

### Install

```bash
corepack enable
pnpm install
```

### Validate The Repo

```bash
pnpm typecheck
pnpm test
pnpm build
```

### Start Temporal Locally

```bash
temporal server start-dev
```

### Run The Demo

Start the worker in one terminal:

```bash
pnpm worker:status-engine
```

Run the guided client in another:

```bash
pnpm workflow:status-engine
```

## Repository Layout

```text
src/
├── lib/
│   ├── schemas/               # Shared Zod contracts
│   └── temporal/              # Config, connection, retries, worker helpers, workflow IDs
├── scripts/
│   └── bundle-workflows.ts    # Production workflow bundling
├── testing/
│   └── temporal.ts            # Time-skipping test helpers
└── workflows/
    ├── index.ts               # Workflow export entrypoint used by workers/tests
    └── status-engine/         # Status-engine demo package
```

## Key Commands

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm worker:status-engine
pnpm workflow:status-engine
```

## Documentation

- [DEVELOPERS.md](./DEVELOPERS.md): commands and development conventions
- [docs/status-engine-demo.md](./docs/status-engine-demo.md): lifecycle starter walkthrough and rollout runbooks
- [docs/status-engine-rivian-readout.md](./docs/status-engine-rivian-readout.md): Rivian-facing assessment of how the current demo maps to the email request
- [docs/testing.md](./docs/testing.md): testing patterns and expectations
- [docs/temporal-patterns.md](./docs/temporal-patterns.md): orchestration patterns used in the repo
- [docs/temporal-primitives.md](./docs/temporal-primitives.md): Temporal SDK concepts used by the workflows
- [docs/write-new-workflow.md](./docs/write-new-workflow.md): guide for adding another workflow package to this repo

## Development Notes

- Keep workflow code deterministic. External I/O, clocks, and side effects belong in activities.
- Use shared schemas for workflow inputs, outputs, and activity payloads.
- Run `pnpm build` before production-style worker execution so `dist/workflow-bundle.js` exists.
- The status-engine demo uses in-memory activity adapters as teaching seams; they are intentionally replaceable.

## License

[MIT License](LICENSE)
