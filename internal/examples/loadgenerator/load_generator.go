package loadgenerator

import (
	"context"
	"fmt"
	"time"

	"go.temporal.io/sdk/workflow"
)

const MaxConcurrentActivitiesPerWorkflow = 2000

var maxConcurrentActivitiesPerWorkflow = MaxConcurrentActivitiesPerWorkflow

type GenerateLoadWorkflowInput struct {
	ActivitiesPerSecond       int                `json:"activitiesPerSecond"`
	DurationSeconds           int                `json:"durationSeconds"`
	ContinueAsNewAfterSeconds int                `json:"continueAsNewAfterSeconds"`
	State                     LoadGeneratorState `json:"state"`
}

type LoadGeneratorState struct {
	CompletedSeconds        int `json:"completedSeconds"`
	TotalActivitiesExecuted int `json:"totalActivitiesExecuted"`
}

type GenerateLoadWorkflowOutput struct {
	CompletedSeconds        int `json:"completedSeconds"`
	TotalActivitiesExecuted int `json:"totalActivitiesExecuted"`
}

type RunActivityWorkflowInput struct {
	NumberOfActivities int `json:"numberOfActivities"`
}

type RunActivityWorkflowOutput struct {
	TotalActivitiesExecuted int `json:"totalActivitiesExecuted"`
}

type NoopActivityInput struct {
	Message string `json:"message"`
}

type NoopActivityOutput struct {
	Echo string `json:"echo"`
}

func GenerateLoadWorkflow(ctx workflow.Context, input GenerateLoadWorkflowInput) (GenerateLoadWorkflowOutput, error) {
	applyLoadGeneratorDefaults(&input)
	if err := input.Validate(); err != nil {
		return GenerateLoadWorkflowOutput{}, err
	}

	remainingSeconds := input.DurationSeconds - input.State.CompletedSeconds
	secondsThisRun := min(remainingSeconds, input.ContinueAsNewAfterSeconds)

	for second := 0; second < secondsThisRun; second++ {
		totalForSecond, err := executeLoadForOneSecond(ctx, input.ActivitiesPerSecond, input.State.CompletedSeconds)
		if err != nil {
			return GenerateLoadWorkflowOutput{}, err
		}

		input.State.CompletedSeconds++
		input.State.TotalActivitiesExecuted += totalForSecond

		if input.State.CompletedSeconds < input.DurationSeconds {
			if err := workflow.Sleep(ctx, time.Second); err != nil {
				return GenerateLoadWorkflowOutput{}, err
			}
		}
	}

	if input.State.CompletedSeconds < input.DurationSeconds {
		return GenerateLoadWorkflowOutput{}, workflow.NewContinueAsNewError(ctx, GenerateLoadWorkflow, input)
	}

	return GenerateLoadWorkflowOutput{
		CompletedSeconds:        input.State.CompletedSeconds,
		TotalActivitiesExecuted: input.State.TotalActivitiesExecuted,
	}, nil
}

func RunActivityWorkflow(ctx workflow.Context, input RunActivityWorkflowInput) (RunActivityWorkflowOutput, error) {
	if err := input.Validate(); err != nil {
		return RunActivityWorkflowOutput{}, err
	}

	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 5 * time.Second,
	})

	futures := make([]workflow.Future, 0, input.NumberOfActivities)
	for index := 0; index < input.NumberOfActivities; index++ {
		futures = append(futures, workflow.ExecuteActivity(ctx, NoopActivity, NoopActivityInput{
			Message: "ping",
		}))
	}

	total := 0
	for _, future := range futures {
		var activityOutput NoopActivityOutput
		if err := future.Get(ctx, &activityOutput); err != nil {
			return RunActivityWorkflowOutput{}, err
		}

		total++
	}

	return RunActivityWorkflowOutput{
		TotalActivitiesExecuted: total,
	}, nil
}

func NoopActivity(_ context.Context, input NoopActivityInput) (NoopActivityOutput, error) {
	if input.Message == "" {
		return NoopActivityOutput{}, fmt.Errorf("message is required")
	}

	return NoopActivityOutput{
		Echo: input.Message,
	}, nil
}

func (input GenerateLoadWorkflowInput) Validate() error {
	if input.ActivitiesPerSecond <= 0 {
		return fmt.Errorf("activitiesPerSecond must be greater than zero")
	}

	if input.DurationSeconds <= 0 {
		return fmt.Errorf("durationSeconds must be greater than zero")
	}

	if input.ContinueAsNewAfterSeconds <= 0 {
		return fmt.Errorf("continueAsNewAfterSeconds must be greater than zero")
	}

	if input.State.CompletedSeconds < 0 {
		return fmt.Errorf("state.completedSeconds must be zero or greater")
	}

	if input.State.CompletedSeconds > input.DurationSeconds {
		return fmt.Errorf("state.completedSeconds cannot exceed durationSeconds")
	}

	if input.State.TotalActivitiesExecuted < 0 {
		return fmt.Errorf("state.totalActivitiesExecuted must be zero or greater")
	}

	return nil
}

func (input RunActivityWorkflowInput) Validate() error {
	if input.NumberOfActivities <= 0 {
		return fmt.Errorf("numberOfActivities must be greater than zero")
	}

	if input.NumberOfActivities > maxConcurrentActivitiesPerWorkflow {
		return fmt.Errorf("numberOfActivities cannot exceed %d", maxConcurrentActivitiesPerWorkflow)
	}

	return nil
}

func applyLoadGeneratorDefaults(input *GenerateLoadWorkflowInput) {
	if input.ContinueAsNewAfterSeconds <= 0 {
		input.ContinueAsNewAfterSeconds = min(5, input.DurationSeconds)
		if input.ContinueAsNewAfterSeconds <= 0 {
			input.ContinueAsNewAfterSeconds = 1
		}
	}
}

func executeLoadForOneSecond(
	ctx workflow.Context,
	activitiesPerSecond int,
	secondOffset int,
) (int, error) {
	remainingActivities := activitiesPerSecond
	futures := make([]workflow.ChildWorkflowFuture, 0)
	info := workflow.GetInfo(ctx)

	for chunk := 0; remainingActivities > 0; chunk++ {
		chunkSize := min(remainingActivities, maxConcurrentActivitiesPerWorkflow)
		childCtx := workflow.WithChildOptions(ctx, workflow.ChildWorkflowOptions{
			WorkflowID: fmt.Sprintf(
				"%s-%s-load-batch-%d-%d",
				info.WorkflowExecution.ID,
				info.WorkflowExecution.RunID,
				secondOffset,
				chunk,
			),
		})

		futures = append(futures, workflow.ExecuteChildWorkflow(childCtx, RunActivityWorkflow, RunActivityWorkflowInput{
			NumberOfActivities: chunkSize,
		}))
		remainingActivities -= chunkSize
	}

	total := 0
	for _, future := range futures {
		var result RunActivityWorkflowOutput
		if err := future.Get(ctx, &result); err != nil {
			return 0, err
		}

		total += result.TotalActivitiesExecuted
	}

	return total, nil
}

func min(left int, right int) int {
	if left < right {
		return left
	}

	return right
}
