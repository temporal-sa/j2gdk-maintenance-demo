# Write a New Workflow

Use this repository layout when adding a new Temporal demo:

1. Create a new package under `internal/examples/<demo>`.
2. Define exported input and output structs.
3. Implement activities as plain Go functions.
4. Implement the workflow function.
5. Register everything in `internal/worker/workers.go`.
6. Add a runnable CLI entrypoint under `cmd/`.
7. Add tests next to the package.

## Recommended Package Shape

```text
internal/examples/example/
├── example.go
└── example_test.go
```

Keep the first version compact. Split into multiple files only when the package is getting hard to navigate.

## Go Workflow Checklist

- Validate external inputs.
- Use `workflow.WithActivityOptions` before activity calls.
- Keep nondeterministic behavior in activities.
- Use signals or queries only when the workflow needs external control or visibility.
- Use child workflows or continue-as-new when the pattern benefits from them.

## Runnable Entry Point

Each example should have one simple `go run ./cmd/<demo>` entrypoint that:

- loads runtime config
- connects a Temporal client
- starts or executes the workflow
- prints the result
