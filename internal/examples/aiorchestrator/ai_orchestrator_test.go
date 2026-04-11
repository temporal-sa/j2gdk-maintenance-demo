package aiorchestrator

import (
	"context"
	"strings"
	"testing"
	"time"

	"go.temporal.io/sdk/testsuite"
)

func TestPlanAIStepActivityRequestsToolBeforeDraftingAResponse(t *testing.T) {
	t.Parallel()

	decision, err := PlanAIStepActivity(context.Background(), AIPlannerInput{
		Prompt:             "Explain Temporal",
		SystemPrompt:       "Be concise.",
		Step:               1,
		MaxSteps:           4,
		RequireApproval:    false,
		ApprovalState:      approvalStatePending,
		KnowledgeBaseTopic: "temporal",
	})
	if err != nil {
		t.Fatalf("PlanAIStepActivity returned error: %v", err)
	}

	if decision.Kind != "tool" {
		t.Fatalf("expected tool decision, got %q", decision.Kind)
	}

	if decision.ToolInput.Topic != "temporal" {
		t.Fatalf("expected topic temporal, got %q", decision.ToolInput.Topic)
	}
}

func TestExecuteAIToolActivityUsesFallbackKnowledgeForUnknownTopics(t *testing.T) {
	t.Parallel()

	result, err := ExecuteAIToolActivity(context.Background(), AIToolExecutionInput{
		ToolName: AIToolLookupKnowledgeBase,
		Topic:    "unknown-topic",
		Prompt:   "How should I structure the workflow?",
	})
	if err != nil {
		t.Fatalf("ExecuteAIToolActivity returned error: %v", err)
	}

	if !strings.Contains(result.Output, "Use Temporal activities for non-deterministic work") {
		t.Fatalf("expected fallback output, got %q", result.Output)
	}
}

func TestAIOrchestratorWorkflowReturnsAwaitingApprovalWhenNoReviewArrives(t *testing.T) {
	t.Parallel()

	environment := newAIWorkflowEnvironment()
	environment.ExecuteWorkflow(AIOrchestratorWorkflow, AIOrchestratorInput{
		Prompt:             "Ship the draft",
		RequireApproval:    true,
		Provider:           "mock",
		KnowledgeBaseTopic: "temporal",
		ApprovalTimeout:    time.Minute,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}

	var result AIOrchestratorOutput
	if err := environment.GetWorkflowResult(&result); err != nil {
		t.Fatalf("get workflow result: %v", err)
	}

	if result.Status != AIStatusAwaitingApproval {
		t.Fatalf("expected status %q, got %q", AIStatusAwaitingApproval, result.Status)
	}

	if result.Approved != nil {
		t.Fatalf("expected approved to be nil")
	}
}

func TestAIOrchestratorWorkflowCompletesAfterApproval(t *testing.T) {
	t.Parallel()

	environment := newAIWorkflowEnvironment()
	environment.RegisterDelayedCallback(func() {
		environment.SignalWorkflow(AIApprovalSignalName, AIApprovalSignal{
			Approved:   true,
			ReviewedBy: "reviewer@example.com",
		})
	}, time.Second)

	environment.ExecuteWorkflow(AIOrchestratorWorkflow, AIOrchestratorInput{
		Prompt:             "Explain Temporal",
		RequireApproval:    true,
		Provider:           "mock",
		KnowledgeBaseTopic: "temporal",
		ApprovalTimeout:    time.Minute,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}

	var result AIOrchestratorOutput
	if err := environment.GetWorkflowResult(&result); err != nil {
		t.Fatalf("get workflow result: %v", err)
	}

	if result.Status != AIStatusCompleted {
		t.Fatalf("expected status %q, got %q", AIStatusCompleted, result.Status)
	}

	if result.Approved == nil || !*result.Approved {
		t.Fatalf("expected approved to be true")
	}
}

func TestAIOrchestratorWorkflowReturnsRejectedAfterReviewerDeclines(t *testing.T) {
	t.Parallel()

	environment := newAIWorkflowEnvironment()
	environment.RegisterDelayedCallback(func() {
		environment.SignalWorkflow(AIApprovalSignalName, AIApprovalSignal{
			Approved:   false,
			ReviewedBy: "reviewer@example.com",
			Comment:    "Needs changes",
		})
	}, time.Second)

	environment.ExecuteWorkflow(AIOrchestratorWorkflow, AIOrchestratorInput{
		Prompt:             "Explain Temporal",
		RequireApproval:    true,
		Provider:           "mock",
		KnowledgeBaseTopic: "temporal",
		ApprovalTimeout:    time.Minute,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}

	var result AIOrchestratorOutput
	if err := environment.GetWorkflowResult(&result); err != nil {
		t.Fatalf("get workflow result: %v", err)
	}

	if result.Status != AIStatusRejected {
		t.Fatalf("expected status %q, got %q", AIStatusRejected, result.Status)
	}

	if result.Answer != "Needs changes" {
		t.Fatalf("expected rejection comment, got %q", result.Answer)
	}
}

func TestAIOrchestratorWorkflowReportsQueryStatusTransitions(t *testing.T) {
	t.Parallel()

	environment := newAIWorkflowEnvironment()
	environment.RegisterDelayedCallback(func() {
		queryResult, err := environment.QueryWorkflow(AIWorkflowStatusQueryName)
		if err != nil {
			t.Errorf("query workflow: %v", err)
			return
		}

		var status AIWorkflowStatus
		if err := queryResult.Get(&status); err != nil {
			t.Errorf("decode query result: %v", err)
			return
		}

		if status.Status != AIStatusAwaitingApproval {
			t.Errorf("expected awaiting approval status, got %q", status.Status)
		}

		if !status.PendingApproval {
			t.Errorf("expected pending approval to be true")
		}

		environment.SignalWorkflow(AIApprovalSignalName, AIApprovalSignal{
			Approved:   true,
			ReviewedBy: "reviewer@example.com",
		})
	}, time.Second)

	environment.ExecuteWorkflow(AIOrchestratorWorkflow, AIOrchestratorInput{
		Prompt:             "Explain Temporal",
		RequireApproval:    true,
		Provider:           "mock",
		KnowledgeBaseTopic: "temporal",
		ApprovalTimeout:    time.Minute,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}
}

func TestAIOrchestratorWorkflowFailsWhenStepLimitIsExceeded(t *testing.T) {
	t.Parallel()

	environment := newAIWorkflowEnvironment()
	environment.ExecuteWorkflow(AIOrchestratorWorkflow, AIOrchestratorInput{
		Prompt:             "Explain Temporal",
		MaxSteps:           1,
		Provider:           "mock",
		KnowledgeBaseTopic: "temporal",
		ApprovalTimeout:    time.Minute,
	})

	workflowErr := environment.GetWorkflowError()
	if workflowErr == nil {
		t.Fatalf("expected workflow error")
	}

	if !strings.Contains(workflowErr.Error(), "AI workflow exceeded 1 planning steps") {
		t.Fatalf("expected step limit error, got %v", workflowErr)
	}
}

func newAIWorkflowEnvironment() *testsuite.TestWorkflowEnvironment {
	var suite testsuite.WorkflowTestSuite
	environment := suite.NewTestWorkflowEnvironment()
	environment.RegisterWorkflow(AIOrchestratorWorkflow)
	environment.RegisterActivity(PlanAIStepActivity)
	environment.RegisterActivity(ExecuteAIToolActivity)
	return environment
}
