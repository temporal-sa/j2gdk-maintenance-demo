# Temporal TypeScript AI Template

A TypeScript-first template for building durable AI and workflow applications on Temporal. The repo is optimized for modern Node development with `pnpm`, strict TypeScript, Zod-validated contracts, workflow bundling, time-skipping tests, and AI-agent-friendly project guidance.

## What’s Included

- Canonical HTTP starter workflow in [src/workflows/http](./src/workflows/http)
- Ported crawler and load-generator examples in TypeScript
- A provider-agnostic AI orchestration example with tool calls and approval signals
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

### Run The Canonical HTTP Example

Start the worker in one terminal:

```bash
pnpm worker:http
```

Execute the workflow in another terminal:

```bash
pnpm workflow:http
```

### Try The Other Examples

```bash
pnpm worker:crawler
pnpm workflow:crawler

pnpm worker:load-generator
pnpm workflow:load-generator

pnpm worker:ai-orchestrator
pnpm workflow:ai-orchestrator

pnpm worker:status-engine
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
    ├── http/                  # Canonical quickstart workflow
    └── examples/
        ├── ai-orchestrator/
        ├── crawler/
        ├── load-generator/
        └── status-engine/
```

## Development Notes

- Keep workflow code deterministic. External I/O, model calls, and clocks belong in activities.
- Use shared Zod schemas for workflow inputs, outputs, and activity payloads.
- Use `pnpm build` before running production workers so `dist/workflow-bundle.js` is available.
- Read [DEVELOPERS.md](./DEVELOPERS.md) for commands and conventions.
- Read [docs/testing.md](./docs/testing.md) and [docs/temporal-patterns.md](./docs/temporal-patterns.md) before adding new workflow features.
- Read [docs/status-engine-demo.md](./docs/status-engine-demo.md) for the lifecycle starter walkthrough and rollout runbooks.

## License

[MIT License](LICENSE)
