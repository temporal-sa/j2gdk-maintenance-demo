package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"

	"github.com/your-org/temporal-go-template/internal/config"
	templateruntime "github.com/your-org/temporal-go-template/internal/temporal"
	templateworker "github.com/your-org/temporal-go-template/internal/worker"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	client, err := templateruntime.Dial(cfg)
	if err != nil {
		log.Fatalf("connect temporal client: %v", err)
	}
	defer client.Close()

	workers := templateworker.BuildAll(client, cfg)
	for _, currentWorker := range workers {
		if err := currentWorker.Start(); err != nil {
			log.Fatalf("start worker: %v", err)
		}
	}

	log.Printf(
		"workers started for queues: http=%s crawler=%s load-generator=%s ai-orchestrator=%s",
		cfg.Temporal.TaskQueues.HTTP,
		cfg.Temporal.TaskQueues.Crawler,
		cfg.Temporal.TaskQueues.LoadGenerator,
		cfg.Temporal.TaskQueues.AIOrchestrator,
	)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()

	for index := len(workers) - 1; index >= 0; index-- {
		workers[index].Stop()
	}
}
