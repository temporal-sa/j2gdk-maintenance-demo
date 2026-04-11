package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	defaultTemporalAddress         = "localhost:7233"
	defaultTemporalNamespace       = "default"
	defaultHTTPTaskQueue           = "http-task-queue"
	defaultCrawlerTaskQueue        = "crawler-task-queue"
	defaultLoadGeneratorTaskQueue  = "load-generator-task-queue"
	defaultAIOrchestratorTaskQueue = "ai-orchestrator-task-queue"
	defaultAIProvider              = "mock"
	defaultAIMaxSteps              = 4
	defaultAIApprovalTimeout       = 5 * time.Minute
)

type RuntimeConfig struct {
	Temporal TemporalConfig
	AI       AIConfig
}

type TemporalConfig struct {
	Address    string
	Namespace  string
	TaskQueues TaskQueues
}

type TaskQueues struct {
	HTTP           string
	Crawler        string
	LoadGenerator  string
	AIOrchestrator string
}

type AIConfig struct {
	Provider        string
	MaxSteps        int
	ApprovalTimeout time.Duration
}

type LookupEnvFunc func(string) (string, bool)

func Load() (RuntimeConfig, error) {
	return FromLookup(os.LookupEnv)
}

func FromLookup(lookup LookupEnvFunc) (RuntimeConfig, error) {
	provider := getString(lookup, "AI_PROVIDER", defaultAIProvider)
	if provider != defaultAIProvider {
		return RuntimeConfig{}, fmt.Errorf("unsupported AI_PROVIDER %q", provider)
	}

	maxSteps, err := getPositiveInt(lookup, "AI_MAX_STEPS", defaultAIMaxSteps)
	if err != nil {
		return RuntimeConfig{}, err
	}

	approvalTimeout, err := getDuration(lookup, "AI_APPROVAL_TIMEOUT", defaultAIApprovalTimeout)
	if err != nil {
		return RuntimeConfig{}, err
	}

	return RuntimeConfig{
		Temporal: TemporalConfig{
			Address:   getString(lookup, "TEMPORAL_ADDRESS", defaultTemporalAddress),
			Namespace: getString(lookup, "TEMPORAL_NAMESPACE", defaultTemporalNamespace),
			TaskQueues: TaskQueues{
				HTTP:           getString(lookup, "HTTP_TASK_QUEUE", defaultHTTPTaskQueue),
				Crawler:        getString(lookup, "CRAWLER_TASK_QUEUE", defaultCrawlerTaskQueue),
				LoadGenerator:  getString(lookup, "LOAD_GENERATOR_TASK_QUEUE", defaultLoadGeneratorTaskQueue),
				AIOrchestrator: getString(lookup, "AI_ORCHESTRATOR_TASK_QUEUE", defaultAIOrchestratorTaskQueue),
			},
		},
		AI: AIConfig{
			Provider:        provider,
			MaxSteps:        maxSteps,
			ApprovalTimeout: approvalTimeout,
		},
	}, nil
}

func getString(lookup LookupEnvFunc, key string, fallback string) string {
	value, ok := lookup(key)
	if !ok {
		return fallback
	}

	value = strings.TrimSpace(value)
	if value == "" {
		return fallback
	}

	return value
}

func getPositiveInt(lookup LookupEnvFunc, key string, fallback int) (int, error) {
	value, ok := lookup(key)
	if !ok || strings.TrimSpace(value) == "" {
		return fallback, nil
	}

	parsed, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil {
		return 0, fmt.Errorf("parse %s: %w", key, err)
	}

	if parsed <= 0 {
		return 0, fmt.Errorf("%s must be greater than zero", key)
	}

	return parsed, nil
}

func getDuration(lookup LookupEnvFunc, key string, fallback time.Duration) (time.Duration, error) {
	value, ok := lookup(key)
	if !ok || strings.TrimSpace(value) == "" {
		return fallback, nil
	}

	parsed, err := time.ParseDuration(strings.TrimSpace(value))
	if err != nil {
		return 0, fmt.Errorf("parse %s: %w", key, err)
	}

	if parsed <= 0 {
		return 0, fmt.Errorf("%s must be greater than zero", key)
	}

	return parsed, nil
}
