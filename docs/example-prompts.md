# Example Prompts for Agents

These prompts are designed to generate Temporal demos that fit this Go template.

## Basic Workflow Prompt

```text
Build a Temporal Go workflow that accepts an order request, checks fraud, charges the payment method, and emits a fulfillment-ready result. Follow the repository conventions in AGENTS.md.
```

## AI Workflow Prompt

```text
Build a durable AI workflow in Go using Temporal. Keep orchestration in the workflow, put tool execution in activities, expose status through a query, and use a signal for human approval before delivering the final answer.
```

## Diagram Prompt

```text
Analyze the attached workflow diagram and implement it using the Temporal Go SDK. Use exported structs for payloads, keep workflow code deterministic, and add workflow tests with Temporal testsuite.
```
