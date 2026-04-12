import { z } from 'zod';

const runtimeEnvironmentSchema = z.object({
  TEMPORAL_ADDRESS: z.string().min(1).default('localhost:7233'),
  TEMPORAL_NAMESPACE: z.string().min(1).default('default'),
  TEMPORAL_API_KEY: z.string().min(1).optional(),
  TEMPORAL_TLS: z.enum(['true', 'false']).default('false'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR']).default('INFO'),
  HTTP_TASK_QUEUE: z.string().min(1).default('http-task-queue'),
  CRAWLER_TASK_QUEUE: z.string().min(1).default('crawler-task-queue'),
  LOAD_GENERATOR_TASK_QUEUE: z.string().min(1).default('load-generator-task-queue'),
  AI_ORCHESTRATOR_TASK_QUEUE: z.string().min(1).default('ai-orchestrator-task-queue'),
  STATUS_ENGINE_TASK_QUEUE: z.string().min(1).default('status-engine-task-queue'),
  AI_PROVIDER: z.enum(['mock']).default('mock'),
  AI_MAX_STEPS: z.coerce.number().int().positive().max(8).default(4),
  AI_APPROVAL_TIMEOUT_MS: z.coerce.number().int().positive().max(3_600_000).default(300_000),
  WORKFLOW_BUNDLE_PATH: z.string().min(1).default('dist/workflow-bundle.js'),
});

export interface RuntimeConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly logLevel: 'TRACE' | 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  readonly temporal: {
    readonly address: string;
    readonly namespace: string;
    readonly apiKey?: string;
    readonly tls: boolean;
    readonly workflowBundlePath: string;
    readonly taskQueues: {
      readonly http: string;
      readonly crawler: string;
      readonly loadGenerator: string;
      readonly aiOrchestrator: string;
      readonly statusEngine: string;
    };
  };
  readonly ai: {
    readonly provider: 'mock';
    readonly maxSteps: number;
    readonly approvalTimeoutMs: number;
  };
}

export function getRuntimeConfig(source: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const parsed = runtimeEnvironmentSchema.parse(source);

  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    temporal: {
      address: parsed.TEMPORAL_ADDRESS,
      namespace: parsed.TEMPORAL_NAMESPACE,
      ...(parsed.TEMPORAL_API_KEY ? { apiKey: parsed.TEMPORAL_API_KEY } : {}),
      tls: parsed.TEMPORAL_TLS === 'true',
      workflowBundlePath: parsed.WORKFLOW_BUNDLE_PATH,
      taskQueues: {
        http: parsed.HTTP_TASK_QUEUE,
        crawler: parsed.CRAWLER_TASK_QUEUE,
        loadGenerator: parsed.LOAD_GENERATOR_TASK_QUEUE,
        aiOrchestrator: parsed.AI_ORCHESTRATOR_TASK_QUEUE,
        statusEngine: parsed.STATUS_ENGINE_TASK_QUEUE,
      },
    },
    ai: {
      provider: parsed.AI_PROVIDER,
      maxSteps: parsed.AI_MAX_STEPS,
      approvalTimeoutMs: parsed.AI_APPROVAL_TIMEOUT_MS,
    },
  };
}
