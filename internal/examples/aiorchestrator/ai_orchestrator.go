package aiorchestrator

import (
	"context"
	"fmt"
	"strings"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
)

const (
	AIApprovalSignalName      = "aiApproval"
	AIWorkflowStatusQueryName = "aiWorkflowStatus"
	AIToolLookupKnowledgeBase = "lookupKnowledgeBase"

	AIStatusPlanning         = "planning"
	AIStatusRunningTool      = "running-tool"
	AIStatusAwaitingApproval = "awaiting-approval"
	AIStatusCompleted        = "completed"
	AIStatusRejected         = "rejected"

	approvalStatePending  = "pending"
	approvalStateApproved = "approved"
	approvalStateRejected = "rejected"
)

var knowledgeBaseByTopic = map[string]string{
	"temporal": "Temporal persists workflow state durably, retries activities, and supports signals, queries, and versioning.",
	"ai":       "Durable AI agents keep orchestration in workflows and model or tool calls inside activities.",
}

type AIOrchestratorInput struct {
	Prompt             string        `json:"prompt"`
	SystemPrompt       string        `json:"systemPrompt"`
	MaxSteps           int           `json:"maxSteps"`
	RequireApproval    bool          `json:"requireApproval"`
	Provider           string        `json:"provider"`
	KnowledgeBaseTopic string        `json:"knowledgeBaseTopic"`
	ApprovalTimeout    time.Duration `json:"approvalTimeout"`
}

type AIToolResult struct {
	ToolName string `json:"toolName"`
	Output   string `json:"output"`
}

type AIApprovalSignal struct {
	Approved   bool   `json:"approved"`
	ReviewedBy string `json:"reviewedBy"`
	Comment    string `json:"comment,omitempty"`
}

type AIWorkflowStatus struct {
	Status          string         `json:"status"`
	Steps           int            `json:"steps"`
	PendingApproval bool           `json:"pendingApproval"`
	LatestDecision  string         `json:"latestDecision,omitempty"`
	ToolResults     []AIToolResult `json:"toolResults"`
}

type AIOrchestratorOutput struct {
	Status            string         `json:"status"`
	Answer            string         `json:"answer"`
	Steps             int            `json:"steps"`
	ToolResults       []AIToolResult `json:"toolResults"`
	ApprovalRequested bool           `json:"approvalRequested"`
	Approved          *bool          `json:"approved"`
}

type AIPlannerInput struct {
	Prompt             string         `json:"prompt"`
	SystemPrompt       string         `json:"systemPrompt"`
	Step               int            `json:"step"`
	MaxSteps           int            `json:"maxSteps"`
	RequireApproval    bool           `json:"requireApproval"`
	ApprovalState      string         `json:"approvalState"`
	KnowledgeBaseTopic string         `json:"knowledgeBaseTopic"`
	ToolResults        []AIToolResult `json:"toolResults"`
}

type AIPlannerDecision struct {
	Kind              string               `json:"kind"`
	ToolName          string               `json:"toolName,omitempty"`
	ToolInput         AIToolExecutionInput `json:"toolInput,omitempty"`
	Reason            string               `json:"reason,omitempty"`
	SuggestedResponse string               `json:"suggestedResponse,omitempty"`
	Answer            string               `json:"answer,omitempty"`
	Rationale         string               `json:"rationale,omitempty"`
}

type AIToolExecutionInput struct {
	ToolName string `json:"toolName"`
	Topic    string `json:"topic"`
	Prompt   string `json:"prompt"`
}

func AIOrchestratorWorkflow(ctx workflow.Context, input AIOrchestratorInput) (AIOrchestratorOutput, error) {
	applyAIDefaults(&input)
	if err := input.Validate(); err != nil {
		return AIOrchestratorOutput{}, err
	}

	status := AIStatusPlanning
	steps := 0
	latestDecision := ""
	toolResults := make([]AIToolResult, 0)
	var approvalDecision *AIApprovalSignal

	if err := workflow.SetQueryHandler(ctx, AIWorkflowStatusQueryName, func() (AIWorkflowStatus, error) {
		return AIWorkflowStatus{
			Status:          status,
			Steps:           steps,
			PendingApproval: status == AIStatusAwaitingApproval,
			LatestDecision:  latestDecision,
			ToolResults:     cloneToolResults(toolResults),
		}, nil
	}); err != nil {
		return AIOrchestratorOutput{}, err
	}

	signalChannel := workflow.GetSignalChannel(ctx, AIApprovalSignalName)
	applyApproval := func(signal AIApprovalSignal) {
		approvalDecision = &signal
		if signal.Approved {
			status = AIStatusPlanning
			latestDecision = fmt.Sprintf("Approved by %s", signal.ReviewedBy)
			return
		}

		status = AIStatusRejected
		latestDecision = fmt.Sprintf("Rejected by %s", signal.ReviewedBy)
	}

	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy: &temporal.RetryPolicy{
			InitialInterval:    time.Second,
			MaximumInterval:    5 * time.Second,
			BackoffCoefficient: 2,
		},
	})

	for step := 1; step <= input.MaxSteps; step++ {
		steps = step
		drainApprovalSignals(ctx, signalChannel, applyApproval)

		if approvalDecision != nil && !approvalDecision.Approved {
			return rejectedOutput(steps, toolResults, approvalDecision.Comment), nil
		}

		approvalState := approvalStatePending
		if approvalDecision != nil && approvalDecision.Approved {
			approvalState = approvalStateApproved
		}

		var decision AIPlannerDecision
		if err := workflow.ExecuteActivity(ctx, PlanAIStepActivity, AIPlannerInput{
			Prompt:             input.Prompt,
			SystemPrompt:       input.SystemPrompt,
			Step:               step,
			MaxSteps:           input.MaxSteps,
			RequireApproval:    input.RequireApproval,
			ApprovalState:      approvalState,
			KnowledgeBaseTopic: input.KnowledgeBaseTopic,
			ToolResults:        cloneToolResults(toolResults),
		}).Get(ctx, &decision); err != nil {
			return AIOrchestratorOutput{}, err
		}

		latestDecision = decision.Kind

		switch decision.Kind {
		case "tool":
			status = AIStatusRunningTool
			var toolResult AIToolResult
			if err := workflow.ExecuteActivity(ctx, ExecuteAIToolActivity, decision.ToolInput).Get(ctx, &toolResult); err != nil {
				return AIOrchestratorOutput{}, err
			}

			toolResults = append(toolResults, toolResult)
			status = AIStatusPlanning

		case "approval":
			status = AIStatusAwaitingApproval
			latestDecision = decision.Reason
			drainApprovalSignals(ctx, signalChannel, applyApproval)

			if approvalDecision == nil {
				timedOut, err := waitForApproval(ctx, signalChannel, input.ApprovalTimeout, applyApproval)
				if err != nil {
					return AIOrchestratorOutput{}, err
				}

				if timedOut {
					return AIOrchestratorOutput{
						Status:            AIStatusAwaitingApproval,
						Answer:            decision.SuggestedResponse,
						Steps:             steps,
						ToolResults:       cloneToolResults(toolResults),
						ApprovalRequested: true,
						Approved:          nil,
					}, nil
				}
			}

			if approvalDecision != nil && !approvalDecision.Approved {
				return rejectedOutput(steps, toolResults, approvalDecision.Comment), nil
			}

			status = AIStatusPlanning

		case "final":
			status = AIStatusCompleted
			return AIOrchestratorOutput{
				Status:            AIStatusCompleted,
				Answer:            decision.Answer,
				Steps:             steps,
				ToolResults:       cloneToolResults(toolResults),
				ApprovalRequested: input.RequireApproval,
				Approved:          approvedPointer(input.RequireApproval),
			}, nil

		default:
			return AIOrchestratorOutput{}, temporal.NewNonRetryableApplicationError(
				fmt.Sprintf("unsupported planner decision kind %q", decision.Kind),
				"UnsupportedAIPlannerDecision",
				nil,
			)
		}
	}

	return AIOrchestratorOutput{}, temporal.NewNonRetryableApplicationError(
		fmt.Sprintf("AI workflow exceeded %d planning steps", input.MaxSteps),
		"AIWorkflowStepLimitExceeded",
		nil,
	)
}

func PlanAIStepActivity(_ context.Context, input AIPlannerInput) (AIPlannerDecision, error) {
	if err := input.Validate(); err != nil {
		return AIPlannerDecision{}, err
	}

	if len(input.ToolResults) == 0 {
		return AIPlannerDecision{
			Kind:     "tool",
			ToolName: AIToolLookupKnowledgeBase,
			ToolInput: AIToolExecutionInput{
				ToolName: AIToolLookupKnowledgeBase,
				Topic:    input.KnowledgeBaseTopic,
				Prompt:   input.Prompt,
			},
			Rationale: "Ground the final answer with knowledge-base context first.",
		}, nil
	}

	draft := buildGroundedAnswer(input.Prompt, input.ToolResults)
	if input.RequireApproval && input.ApprovalState == approvalStatePending {
		return AIPlannerDecision{
			Kind:              "approval",
			Reason:            "Human review is required before this answer can be delivered.",
			SuggestedResponse: draft,
		}, nil
	}

	return AIPlannerDecision{
		Kind:      "final",
		Answer:    draft,
		Rationale: "The answer is grounded in the retrieved context.",
	}, nil
}

func ExecuteAIToolActivity(_ context.Context, input AIToolExecutionInput) (AIToolResult, error) {
	if err := input.Validate(); err != nil {
		return AIToolResult{}, err
	}

	switch input.ToolName {
	case AIToolLookupKnowledgeBase:
		entry := knowledgeBaseByTopic[input.Topic]
		if entry == "" {
			entry = "Use Temporal activities for non-deterministic work and workflows for orchestration."
		}

		return AIToolResult{
			ToolName: AIToolLookupKnowledgeBase,
			Output:   fmt.Sprintf("%s Question: %s", entry, input.Prompt),
		}, nil

	default:
		return AIToolResult{}, fmt.Errorf("unsupported toolName %q", input.ToolName)
	}
}

func (input AIOrchestratorInput) Validate() error {
	if strings.TrimSpace(input.Prompt) == "" {
		return fmt.Errorf("prompt is required")
	}

	if strings.TrimSpace(input.SystemPrompt) == "" {
		return fmt.Errorf("systemPrompt is required")
	}

	if input.MaxSteps <= 0 {
		return fmt.Errorf("maxSteps must be greater than zero")
	}

	if input.Provider != "mock" {
		return fmt.Errorf("unsupported provider %q", input.Provider)
	}

	if strings.TrimSpace(input.KnowledgeBaseTopic) == "" {
		return fmt.Errorf("knowledgeBaseTopic is required")
	}

	if input.ApprovalTimeout <= 0 {
		return fmt.Errorf("approvalTimeout must be greater than zero")
	}

	return nil
}

func (input AIPlannerInput) Validate() error {
	if strings.TrimSpace(input.Prompt) == "" {
		return fmt.Errorf("prompt is required")
	}

	if strings.TrimSpace(input.SystemPrompt) == "" {
		return fmt.Errorf("systemPrompt is required")
	}

	if input.Step <= 0 {
		return fmt.Errorf("step must be greater than zero")
	}

	if input.MaxSteps <= 0 {
		return fmt.Errorf("maxSteps must be greater than zero")
	}

	if input.ApprovalState != approvalStatePending &&
		input.ApprovalState != approvalStateApproved &&
		input.ApprovalState != approvalStateRejected {
		return fmt.Errorf("unsupported approvalState %q", input.ApprovalState)
	}

	if strings.TrimSpace(input.KnowledgeBaseTopic) == "" {
		return fmt.Errorf("knowledgeBaseTopic is required")
	}

	return nil
}

func (input AIToolExecutionInput) Validate() error {
	if input.ToolName != AIToolLookupKnowledgeBase {
		return fmt.Errorf("unsupported toolName %q", input.ToolName)
	}

	if strings.TrimSpace(input.Topic) == "" {
		return fmt.Errorf("topic is required")
	}

	if strings.TrimSpace(input.Prompt) == "" {
		return fmt.Errorf("prompt is required")
	}

	return nil
}

func applyAIDefaults(input *AIOrchestratorInput) {
	if strings.TrimSpace(input.SystemPrompt) == "" {
		input.SystemPrompt = "You are a durable AI assistant. Ground answers before responding."
	}

	if input.MaxSteps <= 0 {
		input.MaxSteps = 4
	}

	if strings.TrimSpace(input.Provider) == "" {
		input.Provider = "mock"
	}

	if strings.TrimSpace(input.KnowledgeBaseTopic) == "" {
		input.KnowledgeBaseTopic = "temporal"
	}

	if input.ApprovalTimeout <= 0 {
		input.ApprovalTimeout = 5 * time.Minute
	}
}

func buildGroundedAnswer(prompt string, toolResults []AIToolResult) string {
	supportingContext := make([]string, 0, len(toolResults))
	for _, result := range toolResults {
		supportingContext = append(supportingContext, result.Output)
	}

	return fmt.Sprintf(`Grounded answer for %q: %s`, prompt, strings.Join(supportingContext, " "))
}

func cloneToolResults(toolResults []AIToolResult) []AIToolResult {
	if len(toolResults) == 0 {
		return nil
	}

	cloned := make([]AIToolResult, len(toolResults))
	copy(cloned, toolResults)
	return cloned
}

func drainApprovalSignals(
	ctx workflow.Context,
	channel workflow.ReceiveChannel,
	apply func(AIApprovalSignal),
) {
	for {
		var signal AIApprovalSignal
		if !channel.ReceiveAsync(&signal) {
			return
		}

		apply(signal)
	}
}

func waitForApproval(
	ctx workflow.Context,
	channel workflow.ReceiveChannel,
	timeout time.Duration,
	apply func(AIApprovalSignal),
) (bool, error) {
	timedOut := false
	timerFuture := workflow.NewTimer(ctx, timeout)
	selector := workflow.NewSelector(ctx)

	selector.AddFuture(timerFuture, func(workflow.Future) {
		timedOut = true
	})
	selector.AddReceive(channel, func(receiveChannel workflow.ReceiveChannel, _ bool) {
		var signal AIApprovalSignal
		receiveChannel.Receive(ctx, &signal)
		apply(signal)
	})
	selector.Select(ctx)

	return timedOut, nil
}

func rejectedOutput(steps int, toolResults []AIToolResult, comment string) AIOrchestratorOutput {
	message := comment
	if strings.TrimSpace(message) == "" {
		message = "The human reviewer rejected the response before delivery."
	}

	return AIOrchestratorOutput{
		Status:            AIStatusRejected,
		Answer:            message,
		Steps:             steps,
		ToolResults:       cloneToolResults(toolResults),
		ApprovalRequested: true,
		Approved:          boolPointer(false),
	}
}

func approvedPointer(approvalRequested bool) *bool {
	if !approvalRequested {
		return nil
	}

	return boolPointer(true)
}

func boolPointer(value bool) *bool {
	return &value
}
