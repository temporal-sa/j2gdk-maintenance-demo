# Temporal TypeScript AI Template

## Table of Contents

- [Project Overview](#project-overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Key Concepts for AI Assistants](#key-concepts-for-ai-assistants)
  - [Temporal Architecture Patterns](#temporal-architecture-patterns)
  - [Data Models](#data-models)
  - [Testing](#testing)
  - [Documentation](#documentation)
- [Development Guidelines](#development-guidelines)
  - [Code Quality Standards](#code-quality-standards)
  - [Project Commands](#project-commands)
- [AI Assistant Instructions](#ai-assistant-instructions)
  - [When Working with This Project](#when-working-with-this-project)
  - [Common Tasks](#common-tasks)
  - [Security Considerations](#security-considerations)
- [Example Usage Patterns](#example-usage-patterns)
  - [Creating A New Activity](#creating-a-new-activity)
  - [Creating A New Workflow](#creating-a-new-workflow)
- [Troubleshooting](#troubleshooting)
  - [Common Issues](#common-issues)
  - [Getting Help](#getting-help)

## Project Overview

This is a **Temporal TypeScript SDK project template** designed for building reliable, distributed applications and durable AI systems. The root template is intentionally TypeScript-first and focused on clean patterns that AI coding agents can extend safely.

## Tech Stack

- **Temporal**: Workflow orchestration engine for resilient distributed systems
- **TypeScript 5**: Strict typing with modern ESM and NodeNext resolution
- **Node 24 baseline**: Preferred runtime target for local development and CI
- **pnpm**: Fast package management through `corepack`
- **Zod**: Runtime validation for workflow, activity, and environment contracts
- **Vitest**: Test runner with Temporal time-skipping support

For more information on how to use these tools, see [DEVELOPERS.md](./DEVELOPERS.md).

## Project Structure

```text
temporal-typescript-ai-template/
├── docs/
│   ├── temporal-patterns.md         # Durable AI and Temporal patterns
│   ├── temporal-primitives.md       # Core Temporal TypeScript primitives
│   ├── testing.md                   # Testing standards and examples
│   └── write-new-workflow.md        # Guide for adding new workflows
├── src/
│   ├── lib/
│   │   ├── schemas/                 # Shared Zod schemas and shared types
│   │   └── temporal/                # Runtime config, connection, and worker helpers
│   ├── scripts/
│   │   └── bundle-workflows.ts      # Production workflow bundling
│   ├── testing/
│   │   └── temporal.ts              # Test helpers for time-skipping workflows
│   └── workflows/
│       ├── http/                    # Canonical starter workflow
│       └── examples/
│           ├── ai-orchestrator/     # Durable AI orchestration example
│           ├── crawler/             # Recursive crawl workflow example
│           └── load-generator/      # Continue-as-new and fan-out example
├── AGENTS.md
├── LICENSE
├── package.json
├── README.md
└── pnpm-lock.yaml
```

## Key Concepts for AI Assistants

### Temporal Architecture Patterns

1. **Workflows** (for example `src/workflows/http/workflow.ts`):
   - Orchestration logic that coordinates activities
   - Must be deterministic and replay-safe
   - Use workflow primitives from `@temporalio/workflow`
   - Handle retries, timeouts, signals, queries, and continue-as-new explicitly

2. **Activities** (for example `src/workflows/http/activities.ts`):
   - Side effects like HTTP calls, model invocations, database operations, and file I/O
   - Non-deterministic operations
   - Export plain async functions and register them on workers
   - Can be retried independently with explicit retry policies

3. **Workers** (for example `src/workflows/http/worker.ts`):
   - Processes that execute workflows and activities
   - Connect to a Temporal server
   - Register workflows and activities
   - Should use the shared helper in `src/lib/temporal/worker.ts` so local development and production bundling stay aligned

See [temporal-primitives.md](./docs/temporal-primitives.md) and [temporal-patterns.md](./docs/temporal-patterns.md) for more details.

### Data Models

The project uses **Zod schemas** for runtime validation and inferred TypeScript types. Shared schemas live in `src/lib/schemas/`, and workflow-local `schemas.ts` files re-export the contracts they use.

### Testing

For comprehensive testing standards and guidelines, see [testing.md](./docs/testing.md).

### Documentation

Additional documentation is available:

- [temporal-patterns.md](./docs/temporal-patterns.md): Durable AI and Temporal design patterns
- [temporal-primitives.md](./docs/temporal-primitives.md): Core Temporal SDK primitives and when to use them
- [write-new-workflow.md](./docs/write-new-workflow.md): The fastest path for adding a new workflow package

## Development Guidelines

### Code Quality Standards

- **ESLint**: Flat-config linting with type-aware TypeScript rules
- **Prettier**: Consistent formatting
- **TypeScript Strict Mode**: Full type coverage for exported APIs
- **Vitest Coverage**: Minimum 80% enforced in `vitest.config.ts`
- **Husky + lint-staged**: Automated checks on commit and push

### Project Commands

```bash
corepack enable
pnpm install

pnpm lint
pnpm lint:fix
pnpm format
pnpm typecheck
pnpm test
pnpm build

pnpm worker:http
pnpm workflow:http

pnpm worker:crawler
pnpm workflow:crawler

pnpm worker:load-generator
pnpm workflow:load-generator

pnpm worker:ai-orchestrator
pnpm workflow:ai-orchestrator
```

## AI Assistant Instructions

### When Working With This Project

1. **Understand Temporal Patterns**:
   - Workflows orchestrate and activities execute side effects
   - Workflows must be deterministic and must not call `fetch`, provider SDKs, the filesystem, or clocks directly
   - Activities handle all external interactions
   - Signals and queries should be preferred over polling loops when outside coordination is required

2. **Follow Existing Patterns**:
   - Use Zod schemas for workflow, activity, and environment contracts
   - Implement explicit retry policies and timeouts
   - Add logging with `log` from `@temporalio/workflow` or `@temporalio/activity`
   - Keep worker setup centralized through shared helpers

3. **Testing Approach**:
   - Create unit tests for activities with mocked dependencies
   - Write workflow tests with `TestWorkflowEnvironment.createTimeSkipping()`
   - Test both success and failure scenarios
   - Cover retries, signals, queries, and continue-as-new for non-trivial workflows
   - Test files should end with `.test.ts`

4. **Code Organization**:
   - Keep workflows and activities in separate files
   - Keep schemas close to each workflow package through local `schemas.ts` re-exports
   - Group related functionality in subdirectories
   - Maintain clear separation of concerns

### Common Tasks

#### Adding A New Workflow

For instructions on adding a new workflow to this project, see [write-new-workflow.md](./docs/write-new-workflow.md).

#### Adding External Dependencies

1. Update `package.json`
2. Run `pnpm install`
3. Keep side-effectful SDK usage inside activities
4. Only import workflow-safe libraries into workflow modules

### Security Considerations

- Validate all external inputs with Zod
- Use environment variables for sensitive configuration
- Implement proper authentication for external services
- Follow least-privilege access for workers and activity integrations

## Example Usage Patterns

### Creating A New Activity

```ts
import { z } from 'zod';

export const myActivityInputSchema = z.object({
  data: z.string(),
});

export async function myActivity(rawInput: unknown): Promise<{ result: string }> {
  const input = myActivityInputSchema.parse(rawInput);
  return { result: `Processed: ${input.data}` };
}
```

### Creating A New Workflow

```ts
import { proxyActivities } from '@temporalio/workflow';

import type * as activities from './activities.js';

const { myActivity } = proxyActivities<typeof activities>({
  startToCloseTimeout: '30s',
});

export async function myWorkflow(input: { data: string }) {
  return myActivity(input);
}
```

## Troubleshooting

### Common Issues

- **Determinism Violations**: Move non-deterministic code to activities
- **Workflow Bundle Issues**: Rebuild with `pnpm build` and confirm `WORKFLOW_BUNDLE_PATH`
- **Type Errors**: Re-run `pnpm typecheck` and confirm relative imports use `.js`
- **Test Failures**: Check mocked activity names against `proxyActivities` usage

### Getting Help

- [Temporal Documentation](https://docs.temporal.io/)
- [TypeScript SDK Guide](https://docs.temporal.io/develop/typescript)
- [Community Forum](https://community.temporal.io/)
- Project Documentation: See `docs/` directory for detailed guides

---

This project serves as a template for building production-ready Temporal applications with modern TypeScript practices. Follow the established patterns and testing strategies for consistent, maintainable code.
