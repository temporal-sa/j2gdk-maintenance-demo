# Temporal Go SDK AI Demo Template

## Project Overview

This repository is a Go-first Temporal template for building durable demos, including AI-oriented workflows. It is intentionally code-first, testable, and small enough for an agent to reason about without hidden scaffolding.

## Tech Stack

- Go `1.25+`
- Temporal Go SDK
- Go standard testing package plus Temporal `testsuite`
- `golangci-lint`
- `pre-commit`

## Repository Structure

```text
.
├── cmd/
│   ├── ai-orchestrator-demo/
│   ├── crawler-demo/
│   ├── http-demo/
│   ├── load-generator-demo/
│   └── worker/
├── docs/
├── internal/
│   ├── config/
│   ├── examples/
│   │   ├── aiorchestrator/
│   │   ├── crawler/
│   │   ├── http/
│   │   └── loadgenerator/
│   ├── temporal/
│   └── worker/
├── AGENTS.md
├── DEVELOPERS.md
├── Makefile
└── go.mod
```

## Temporal Patterns for Assistants

### Workflows

- Workflows orchestrate activities and manage durable state.
- Workflows must stay deterministic.
- Use signals and queries when the demo needs external control or visibility.
- Use child workflows and continue-as-new when the pattern genuinely benefits from them. Do not keep a blanket ban on child workflows.

### Activities

- Activities own side effects: HTTP requests, parsing, tool execution, file I/O, model calls.
- Activities should accept and return exported structs.
- Prefer small, explicit activity inputs over loosely typed maps.

### Payloads

- Use exported Go structs for all workflow and activity payloads.
- Keep field names stable and readable because examples double as starter code.
- Validate user-facing inputs close to the boundary.

## Testing Expectations

- `go test ./...` is the canonical test command.
- Use Temporal `testsuite` for workflow tests that need orchestration behavior.
- Use direct unit tests for plain activities where that is simpler.
- Cover both happy paths and failure paths.
- For AI workflows, cover tool selection, approval timeout, approval accepted, approval rejected, and query behavior.

## Development Commands

```bash
go mod tidy
make fmt
make lint
make test
go run ./cmd/worker
go run ./cmd/ai-orchestrator-demo
```

## Guidance for AI Coding Agents

1. Preserve deterministic workflow code. If something touches time, randomness, network, files, or a model, move it into an activity.
2. Keep new demos under `internal/examples/` and register them in `internal/worker/workers.go`.
3. Prefer updating docs when public APIs or commands change.
4. Keep the template runnable without secret-managed providers by default.
5. When extending the AI example, preserve the stable signal name `aiApproval` and query name `aiWorkflowStatus` unless the user explicitly asks to change them.
