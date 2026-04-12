# Temporal TypeScript Status Engine Template

A TypeScript-first Temporal template centered on the status-engine demo in this repo. The project is optimized for modern Node development with `pnpm`, strict TypeScript, Zod-validated contracts, workflow bundling, time-skipping tests, and AI-agent-friendly project guidance.

## What’s Included

- A status-engine lifecycle orchestration demo with long-lived signals, child workflows, migrations, and continue-as-new
- Shared runtime helpers for Temporal connection setup, task queues, retries, workflow IDs, and production bundle loading
- `vitest` coverage thresholds, Prettier, Husky, lint-staged, and GitHub Actions CI
- Root-level [AGENTS.md](./AGENTS.md) instructions for AI coding agents

## Quick Start

### Prerequisites

- Node 24 as the preferred runtime baseline
- `corepack`
- Temporal CLI

### Install

```bash
corepack enable
pnpm install
```

### Validate The Template

```bash
pnpm typecheck
pnpm test
pnpm build
```

### Start Temporal

```bash
temporal server start-dev
```

### Run The Status Engine Demo

Start the worker in one terminal:

```bash
pnpm worker:status-engine
```

Execute the workflow in another terminal:

```bash
pnpm workflow:status-engine
```

## Repository Layout

```text
src/
├── lib/
│   ├── schemas/               # Shared Zod contracts
│   └── temporal/              # Runtime config, connection, retries, worker helpers
├── scripts/
│   └── bundle-workflows.ts    # Production workflow bundling
├── testing/
│   └── temporal.ts            # Time-skipping test helpers
└── workflows/
    ├── index.ts               # Workflow export entrypoint used by workers/tests
    └── status-engine/         # Lifecycle orchestration demo
```

## Development Notes

- Keep workflow code deterministic. External I/O, model calls, and clocks belong in activities.
- Use shared Zod schemas for workflow inputs, outputs, and activity payloads.
- Use `pnpm build` before running production workers so `dist/workflow-bundle.js` is available.
- Read [DEVELOPERS.md](./DEVELOPERS.md) for commands and conventions.
- Read [docs/testing.md](./docs/testing.md) and [docs/temporal-patterns.md](./docs/temporal-patterns.md) before adding new workflow features.
- Read [docs/status-engine-demo.md](./docs/status-engine-demo.md) for the lifecycle starter walkthrough and rollout runbooks.
- Read [docs/status-engine-rivian-readout.md](./docs/status-engine-rivian-readout.md) for the meeting-oriented assessment of how the status-engine demo maps to Rivian's email request.

## License

[MIT License](LICENSE)
