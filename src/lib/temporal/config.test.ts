import { describe, expect, it } from 'vitest';

import { getRuntimeConfig } from './config.js';

describe('getRuntimeConfig', () => {
  it('applies local development defaults', () => {
    const config = getRuntimeConfig({});

    expect(config).toEqual({
      nodeEnv: 'development',
      logLevel: 'INFO',
      temporal: {
        address: 'localhost:7233',
        namespace: 'default',
        tls: false,
        workflowBundlePath: 'dist/workflow-bundle.js',
        taskQueues: {
          http: 'http-task-queue',
          crawler: 'crawler-task-queue',
          loadGenerator: 'load-generator-task-queue',
          aiOrchestrator: 'ai-orchestrator-task-queue',
          statusEngine: 'status-engine-task-queue',
        },
      },
      ai: {
        provider: 'mock',
        maxSteps: 4,
        approvalTimeoutMs: 300_000,
      },
    });
  });

  it('parses explicit cloud-oriented overrides', () => {
    const config = getRuntimeConfig({
      TEMPORAL_ADDRESS: 'cloud.example:7233',
      TEMPORAL_NAMESPACE: 'template.sandbox',
      TEMPORAL_API_KEY: 'secret',
      TEMPORAL_TLS: 'true',
      NODE_ENV: 'production',
      LOG_LEVEL: 'DEBUG',
      HTTP_TASK_QUEUE: 'http-custom',
      CRAWLER_TASK_QUEUE: 'crawler-custom',
      LOAD_GENERATOR_TASK_QUEUE: 'load-custom',
      AI_ORCHESTRATOR_TASK_QUEUE: 'ai-custom',
      STATUS_ENGINE_TASK_QUEUE: 'status-custom',
      AI_MAX_STEPS: '6',
      AI_APPROVAL_TIMEOUT_MS: '600000',
      WORKFLOW_BUNDLE_PATH: '/tmp/workflow-bundle.js',
    });

    expect(config.nodeEnv).toBe('production');
    expect(config.logLevel).toBe('DEBUG');
    expect(config.temporal.address).toBe('cloud.example:7233');
    expect(config.temporal.namespace).toBe('template.sandbox');
    expect(config.temporal.apiKey).toBe('secret');
    expect(config.temporal.tls).toBe(true);
    expect(config.temporal.taskQueues.http).toBe('http-custom');
    expect(config.temporal.taskQueues.crawler).toBe('crawler-custom');
    expect(config.temporal.taskQueues.loadGenerator).toBe('load-custom');
    expect(config.temporal.taskQueues.aiOrchestrator).toBe('ai-custom');
    expect(config.temporal.taskQueues.statusEngine).toBe('status-custom');
    expect(config.temporal.workflowBundlePath).toBe('/tmp/workflow-bundle.js');
    expect(config.ai.maxSteps).toBe(6);
    expect(config.ai.approvalTimeoutMs).toBe(600_000);
  });
});
