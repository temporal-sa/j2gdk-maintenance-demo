# Temporal Go SDK AI Demo Template

This repository is a Go-first template for building Temporal demos, including durable AI orchestration patterns. It ships with four runnable examples:

- `http`: a simple workflow that delegates an HTTP request to an activity
- `crawler`: a recursive crawler that deduplicates links and domains
- `load-generator`: a parent workflow that fans out child workflows and uses continue-as-new
- `ai-orchestrator`: a mock-backed durable AI workflow with tool use, approval gating, and status queries

## Quick Start

### Prerequisites

- Go `1.25+`
- Temporal CLI
- `golangci-lint` if you want to run the full lint target locally

### Bootstrapping

```bash
go mod tidy
make test
```

### Run the Worker

Start a local Temporal dev server:

```bash
temporal server start-dev
```

In a second terminal, start the workers for all task queues:

```bash
go run ./cmd/worker
```

Then run any demo in another terminal:

```bash
go run ./cmd/http-demo
go run ./cmd/crawler-demo
go run ./cmd/load-generator-demo
go run ./cmd/ai-orchestrator-demo
```

## Repository Layout

```text
.
├── cmd/
│   ├── ai-orchestrator-demo/   # Runs the AI workflow
│   ├── crawler-demo/           # Runs the crawler workflow
│   ├── http-demo/              # Runs the HTTP workflow
│   ├── load-generator-demo/    # Runs the load generator workflow
│   └── worker/                 # Starts workers for all task queues
├── docs/
│   ├── example-prompts.md
│   ├── temporal-patterns.md
│   ├── temporal-primitives.md
│   ├── testing.md
│   └── write-new-workflow.md
├── internal/
│   ├── config/                 # Runtime configuration from environment
│   ├── examples/               # Example workflows and activities
│   ├── temporal/               # Shared Temporal client helpers
│   └── worker/                 # Worker registration
├── AGENTS.md                   # AI assistant instructions for this repo
├── DEVELOPERS.md               # Developer workflow guidance
└── Makefile
```

## Runtime Configuration

The template standardizes these environment variables:

- `TEMPORAL_ADDRESS`
- `TEMPORAL_NAMESPACE`
- `HTTP_TASK_QUEUE`
- `CRAWLER_TASK_QUEUE`
- `LOAD_GENERATOR_TASK_QUEUE`
- `AI_ORCHESTRATOR_TASK_QUEUE`
- `AI_PROVIDER`
- `AI_MAX_STEPS`
- `AI_APPROVAL_TIMEOUT`

The AI demo currently supports `AI_PROVIDER=mock` only. That keeps the template deterministic, runnable, and secret-free by default.

## AI Demo Interface

The `ai-orchestrator` example exposes a stable workflow surface built around these exported types:

- `AIOrchestratorInput`
- `AIOrchestratorOutput`
- `AIToolResult`
- `AIApprovalSignal`
- `AIWorkflowStatus`

It also uses stable names for human review integration:

- Signal: `aiApproval`
- Query: `aiWorkflowStatus`

See [`docs/example-prompts.md`](./docs/example-prompts.md) for suggested prompts and [`docs/write-new-workflow.md`](./docs/write-new-workflow.md) for extension guidance.
