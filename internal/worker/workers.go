package worker

import (
	"github.com/your-org/temporal-go-template/internal/config"
	aiorchestrator "github.com/your-org/temporal-go-template/internal/examples/aiorchestrator"
	"github.com/your-org/temporal-go-template/internal/examples/crawler"
	httpdemo "github.com/your-org/temporal-go-template/internal/examples/http"
	"github.com/your-org/temporal-go-template/internal/examples/loadgenerator"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/worker"
)

func BuildAll(client client.Client, cfg config.RuntimeConfig) []worker.Worker {
	httpWorker := worker.New(client, cfg.Temporal.TaskQueues.HTTP, worker.Options{})
	httpWorker.RegisterWorkflow(httpdemo.HTTPWorkflow)
	httpWorker.RegisterActivity(httpdemo.HTTPGetActivity)

	crawlerWorker := worker.New(client, cfg.Temporal.TaskQueues.Crawler, worker.Options{})
	crawlerWorker.RegisterWorkflow(crawler.CrawlerWorkflow)
	crawlerWorker.RegisterActivity(crawler.ParseLinksActivity)

	loadGeneratorWorker := worker.New(client, cfg.Temporal.TaskQueues.LoadGenerator, worker.Options{})
	loadGeneratorWorker.RegisterWorkflow(loadgenerator.GenerateLoadWorkflow)
	loadGeneratorWorker.RegisterWorkflow(loadgenerator.RunActivityWorkflow)
	loadGeneratorWorker.RegisterActivity(loadgenerator.NoopActivity)

	aiWorker := worker.New(client, cfg.Temporal.TaskQueues.AIOrchestrator, worker.Options{})
	aiWorker.RegisterWorkflow(aiorchestrator.AIOrchestratorWorkflow)
	aiWorker.RegisterActivity(aiorchestrator.PlanAIStepActivity)
	aiWorker.RegisterActivity(aiorchestrator.ExecuteAIToolActivity)

	return []worker.Worker{
		httpWorker,
		crawlerWorker,
		loadGeneratorWorker,
		aiWorker,
	}
}
