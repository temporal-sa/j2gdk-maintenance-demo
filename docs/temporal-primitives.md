# Temporal Primitives in This Template

## Workflow

Use workflows for durable orchestration and state transitions.

Common APIs:

- `workflow.ExecuteActivity`
- `workflow.ExecuteChildWorkflow`
- `workflow.NewContinueAsNewError`
- `workflow.SetQueryHandler`
- `workflow.GetSignalChannel`

## Activity

Use activities for nondeterministic work:

- HTTP calls
- parsing external content
- tool execution
- model calls
- filesystem work

## Signal

Use a signal when an external actor needs to change workflow behavior asynchronously.

The AI demo uses signal `aiApproval`.

## Query

Use a query when external callers need a read-only view of workflow state.

The AI demo uses query `aiWorkflowStatus`.

## Child Workflow

Use child workflows when the orchestration pattern is clearer or safer as a separate durable unit.

The load generator demo uses child workflows for activity fanout.

## Continue-as-New

Use continue-as-new when a workflow needs to carry state forward without growing history forever.

The load generator demo uses continue-as-new to roll through multiple load windows.
