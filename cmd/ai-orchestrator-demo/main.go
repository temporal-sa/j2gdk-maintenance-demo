package main

import (
	"context"
	"encoding/json"
	"log"

	"github.com/your-org/temporal-go-template/internal/config"
	aiorchestrator "github.com/your-org/temporal-go-template/internal/examples/aiorchestrator"
	templateruntime "github.com/your-org/temporal-go-template/internal/temporal"
	"go.temporal.io/sdk/client"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	temporalClient, err := templateruntime.Dial(cfg)
	if err != nil {
		log.Fatalf("connect temporal client: %v", err)
	}
	defer temporalClient.Close()

	run, err := temporalClient.ExecuteWorkflow(
		context.Background(),
		client.StartWorkflowOptions{
			ID:        templateruntime.NewWorkflowID("ai-orchestrator-demo"),
			TaskQueue: cfg.Temporal.TaskQueues.AIOrchestrator,
		},
		aiorchestrator.AIOrchestratorWorkflow,
		aiorchestrator.AIOrchestratorInput{
			Prompt:             "Explain why Temporal is useful for durable AI agents.",
			SystemPrompt:       "Be concise and grounded.",
			MaxSteps:           cfg.AI.MaxSteps,
			Provider:           cfg.AI.Provider,
			KnowledgeBaseTopic: "temporal",
			ApprovalTimeout:    cfg.AI.ApprovalTimeout,
		},
	)
	if err != nil {
		log.Fatalf("execute workflow: %v", err)
	}

	var result aiorchestrator.AIOrchestratorOutput
	if err := run.Get(context.Background(), &result); err != nil {
		log.Fatalf("get workflow result: %v", err)
	}

	printJSON(result)
}

func printJSON(value any) {
	payload, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		log.Fatalf("marshal output: %v", err)
	}

	log.Printf("\n%s", payload)
}
