GO ?= go

.PHONY: fmt lint test tidy run-worker run-http run-crawler run-load-generator run-ai-orchestrator

fmt:
	$(GO) fmt ./...

lint:
	golangci-lint run

test:
	$(GO) test ./... -coverprofile=coverage.out

tidy:
	$(GO) mod tidy

run-worker:
	$(GO) run ./cmd/worker

run-http:
	$(GO) run ./cmd/http-demo

run-crawler:
	$(GO) run ./cmd/crawler-demo

run-load-generator:
	$(GO) run ./cmd/load-generator-demo

run-ai-orchestrator:
	$(GO) run ./cmd/ai-orchestrator-demo

