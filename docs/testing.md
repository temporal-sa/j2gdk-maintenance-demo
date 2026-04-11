# Testing Standards

This template uses the Go standard testing package together with the Temporal Go SDK `testsuite`.

## Canonical Command

```bash
go test ./...
```

## What to Test

- Activity success and failure behavior
- Workflow orchestration and data flow
- Signals and queries when a workflow exposes them
- Child workflow behavior when a demo uses fanout
- Continue-as-new behavior when a workflow carries state across runs

## Recommended Structure

- Put tests next to the package they exercise.
- Use plain unit tests for small activities.
- Use `testsuite.WorkflowTestSuite` when the behavior depends on Temporal orchestration.

## Example Workflow Test Skeleton

```go
func TestExampleWorkflow(t *testing.T) {
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()

	env.RegisterWorkflow(ExampleWorkflow)
	env.RegisterActivity(ExampleActivity)

	env.ExecuteWorkflow(ExampleWorkflow, ExampleInput{Message: "hello"})

	if err := env.GetWorkflowError(); err != nil {
		t.Fatalf("workflow failed: %v", err)
	}
}
```

## Template-Specific Acceptance Cases

- `http`: request success and request failure propagation
- `crawler`: link extraction, deduplication, and `maxLinks` enforcement
- `load-generator`: child workflow fanout and continue-as-new completion
- `ai-orchestrator`: tool-first planning, approval timeout, approval accepted, approval rejected, query status visibility, and max-step failure
