# Development Guide

This template uses a modern Node and TypeScript toolchain tuned for Temporal development.

## Tooling

- `pnpm` for package management
- TypeScript with `moduleResolution: NodeNext`
- Zod for runtime validation
- ESLint flat config + Prettier
- Vitest with `@temporalio/testing` for time-skipping workflow tests
- Husky + lint-staged for local git hooks

## Common Commands

```bash
corepack enable
pnpm install

pnpm lint
pnpm lint:fix
pnpm format
pnpm typecheck
pnpm test
pnpm build
```

## Workflow Development

### Local Execution

Use the source module graph during development:

```bash
pnpm worker:http
pnpm workflow:http
```

The worker helper in `src/lib/temporal/worker.ts` automatically switches to the prebuilt workflow bundle when `NODE_ENV=production` and `dist/workflow-bundle.js` exists.

### Production Build

```bash
pnpm build
```

This does two things:

1. Compiles TypeScript into `dist/`
2. Bundles workflow code into `dist/workflow-bundle.js`

Production workers should run with `NODE_ENV=production`.

## Validation And Contracts

- Put runtime contracts in `src/lib/schemas/`
- Re-export per-workflow schemas from local `schemas.ts` files when it improves ergonomics
- Parse external input at the edge: clients, activities, env parsing, and workflow entrypoints
- Keep workflow state plain and serializable

## Determinism Rules

- Workflows must not call `fetch`, model SDKs, databases, or the filesystem
- Put all non-deterministic work in activities
- Prefer `proxyActivities` with explicit timeouts and retry policies
- Use signals and queries for long-running coordination instead of ad hoc polling
- Evolve workflows carefully; add replay-focused tests when changing branching logic or message handlers

## Testing

### Activity Tests

- Call activities directly
- Mock `fetch` or provider adapters with `vi.stubGlobal` and `vi.fn`
- Validate both happy paths and schema failures

### Workflow Tests

- Use `TestWorkflowEnvironment.createTimeSkipping()`
- Create workers with `src/testing/temporal.ts`
- Prefer mocked activities so workflow tests stay deterministic and fast
- Cover retries, cancellations, signals, queries, and continue-as-new where relevant

## Hooks And CI

- Husky uses `.husky/pre-commit` and `.husky/pre-push`
- `lint-staged` formats and lints staged files before commit
- GitHub Actions runs install, lint, typecheck, test, and build on Node 24

## Dependency Updates

Dependabot is configured for npm packages and GitHub Actions in [`.github/dependabot.yml`](./.github/dependabot.yml).
