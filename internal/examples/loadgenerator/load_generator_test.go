package loadgenerator

import (
	"strings"
	"testing"

	"go.temporal.io/sdk/testsuite"
)

func TestGenerateLoadWorkflowFansOutAcrossChildWorkflows(t *testing.T) {
	restoreLimit := maxConcurrentActivitiesPerWorkflow
	maxConcurrentActivitiesPerWorkflow = 5
	t.Cleanup(func() {
		maxConcurrentActivitiesPerWorkflow = restoreLimit
	})

	var suite testsuite.WorkflowTestSuite
	environment := suite.NewTestWorkflowEnvironment()
	environment.RegisterWorkflow(GenerateLoadWorkflow)
	environment.RegisterWorkflow(RunActivityWorkflow)
	environment.RegisterActivity(NoopActivity)

	environment.ExecuteWorkflow(GenerateLoadWorkflow, GenerateLoadWorkflowInput{
		ActivitiesPerSecond:       7,
		DurationSeconds:           1,
		ContinueAsNewAfterSeconds: 1,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}

	var result GenerateLoadWorkflowOutput
	if err := environment.GetWorkflowResult(&result); err != nil {
		t.Fatalf("get workflow result: %v", err)
	}

	if result.TotalActivitiesExecuted != 7 {
		t.Fatalf("expected %d activities, got %d", 7, result.TotalActivitiesExecuted)
	}
}

func TestGenerateLoadWorkflowContinuesAsNewUntilDurationIsComplete(t *testing.T) {
	restoreLimit := maxConcurrentActivitiesPerWorkflow
	maxConcurrentActivitiesPerWorkflow = 5
	t.Cleanup(func() {
		maxConcurrentActivitiesPerWorkflow = restoreLimit
	})

	var suite testsuite.WorkflowTestSuite
	environment := suite.NewTestWorkflowEnvironment()
	environment.RegisterWorkflow(GenerateLoadWorkflow)
	environment.RegisterWorkflow(RunActivityWorkflow)
	environment.RegisterActivity(NoopActivity)

	environment.ExecuteWorkflow(GenerateLoadWorkflow, GenerateLoadWorkflowInput{
		ActivitiesPerSecond:       3,
		DurationSeconds:           3,
		ContinueAsNewAfterSeconds: 1,
	})

	workflowErr := environment.GetWorkflowError()
	if workflowErr == nil {
		t.Fatalf("expected continue-as-new error")
	}

	if !strings.Contains(workflowErr.Error(), "continue as new") {
		t.Fatalf("expected continue-as-new error, got %v", workflowErr)
	}
}
