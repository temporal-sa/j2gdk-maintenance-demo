# Development Guide

This template uses standard Go tooling plus a few explicit conventions to keep Temporal demos easy to extend.

## Core Commands

```bash
go mod tidy
make fmt
make test
make lint
go run ./cmd/worker
go run ./cmd/ai-orchestrator-demo
```

## Tooling

- `go fmt` is the canonical formatter.
- `go test ./...` is the canonical test command.
- `golangci-lint` is the repo-wide linter.
- `pre-commit` runs `gofmt` on commit and `go test` plus `golangci-lint` on push.

## Temporal Structure

- Keep workflows deterministic.
- Put network I/O, filesystem work, model calls, and other side effects in activities.
- Use exported structs for workflow and activity payloads.
- Prefer one package per demo under `internal/examples/`.
- Keep worker registration in `internal/worker/` and CLI entrypoints in `cmd/`.

## Adding a New Demo

1. Create a new package under `internal/examples/<demo>`.
2. Add exported input and output structs.
3. Implement activities as plain Go functions.
4. Implement the workflow with `workflow.ExecuteActivity`, signals, queries, child workflows, or continue-as-new as needed.
5. Register the workflow and activities in `internal/worker/workers.go`.
6. Add a runnable entrypoint under `cmd/`.
7. Add workflow and activity tests under the same package.

## Local Temporal Development

The examples target a local Temporal dev server by default:

```bash
temporal server start-dev
```

If you need to point the template at another namespace or server, set:

```bash
export TEMPORAL_ADDRESS=host:7233
export TEMPORAL_NAMESPACE=your-namespace
```

## AI Demo Notes

The AI example is intentionally mock-backed. Its job is to demonstrate durable orchestration:

- planning in an activity
- tool execution in an activity
- approval gating with a workflow signal
- workflow status inspection with a query

It is not intended to be a production model integration out of the box.
