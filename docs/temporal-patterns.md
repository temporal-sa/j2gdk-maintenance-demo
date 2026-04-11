# Temporal Patterns

## Simple Request-Response

The `http` demo shows the basic pattern:

- validate input in workflow code
- call one activity
- return a typed result

## Recursive Discovery

The `crawler` demo shows:

- breadth-first orchestration
- activity-based page parsing
- deduplication in workflow state
- bounded traversal with `maxLinks`

## Child Workflow Fanout

The `load-generator` demo shows:

- parent workflow planning
- child workflow fanout for large batches
- activity execution inside each child workflow

## Continue-as-New

The `load-generator` demo also shows how to carry progress forward across runs while keeping history bounded.

## Durable AI Orchestration

The `ai-orchestrator` demo shows:

- a planner activity that decides whether to call a tool, request approval, or return a final answer
- a tool activity that returns grounded context from a mock knowledge base
- a workflow signal for human approval
- a workflow query for external status inspection
- bounded multi-step orchestration with a non-retryable step-limit failure
