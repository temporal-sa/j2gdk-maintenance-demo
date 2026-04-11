package main

import (
	"context"
	"encoding/json"
	"log"

	"github.com/your-org/temporal-go-template/internal/config"
	httpdemo "github.com/your-org/temporal-go-template/internal/examples/http"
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
			ID:        templateruntime.NewWorkflowID("http-demo"),
			TaskQueue: cfg.Temporal.TaskQueues.HTTP,
		},
		httpdemo.HTTPWorkflow,
		httpdemo.HTTPRequestInput{
			URL: "https://httpbin.org/anything/http-demo",
		},
	)
	if err != nil {
		log.Fatalf("execute workflow: %v", err)
	}

	var result httpdemo.HTTPWorkflowOutput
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
