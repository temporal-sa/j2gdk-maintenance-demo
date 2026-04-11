import { z } from 'zod';

export const aiToolNameSchema = z.enum(['lookupKnowledgeBase']);

export const aiToolResultSchema = z.object({
  toolName: aiToolNameSchema,
  output: z.string(),
});

export const aiPlannerDecisionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('tool'),
    toolName: aiToolNameSchema,
    input: z.record(z.string(), z.unknown()),
    rationale: z.string(),
  }),
  z.object({
    kind: z.literal('approval'),
    reason: z.string(),
    suggestedResponse: z.string(),
  }),
  z.object({
    kind: z.literal('final'),
    answer: z.string(),
    rationale: z.string(),
  }),
]);

export const aiPlannerInputSchema = z.object({
  prompt: z.string().min(1),
  systemPrompt: z.string().min(1),
  step: z.number().int().positive(),
  maxSteps: z.number().int().positive(),
  requireApproval: z.boolean(),
  approvalState: z.enum(['pending', 'approved', 'rejected']).default('pending'),
  availableTools: z.array(aiToolNameSchema).default(['lookupKnowledgeBase']),
  knowledgeBaseTopic: z.string().min(1),
  toolResults: z.array(aiToolResultSchema).default([]),
});

export const aiToolExecutionInputSchema = z.object({
  toolName: aiToolNameSchema,
  input: z.record(z.string(), z.unknown()),
});

export const aiApprovalSignalSchema = z.object({
  approved: z.boolean(),
  reviewedBy: z.string().min(1),
  comment: z.string().optional(),
});

export const aiOrchestratorInputSchema = z.object({
  prompt: z.string().min(1),
  systemPrompt: z
    .string()
    .min(1)
    .default('You are a durable AI assistant. Ground answers before responding.'),
  maxSteps: z.coerce.number().int().positive().max(8).default(4),
  requireApproval: z.boolean().default(false),
  approvalTimeoutMs: z.coerce.number().int().positive().max(3_600_000).default(300_000),
  provider: z.enum(['mock']).default('mock'),
  knowledgeBaseTopic: z.string().min(1).default('temporal'),
  availableTools: z.array(aiToolNameSchema).default(['lookupKnowledgeBase']),
});

export const aiWorkflowStatusSchema = z.object({
  status: z.enum(['planning', 'running-tool', 'awaiting-approval', 'completed', 'rejected']),
  steps: z.number().int().nonnegative(),
  pendingApproval: z.boolean(),
  latestDecision: z.string().nullable(),
  toolResults: z.array(aiToolResultSchema),
});

export const aiOrchestratorOutputSchema = z.object({
  status: z.enum(['completed', 'awaiting-approval', 'rejected']),
  answer: z.string(),
  steps: z.number().int().nonnegative(),
  toolResults: z.array(aiToolResultSchema),
  approvalRequested: z.boolean(),
  approved: z.boolean().nullable(),
});

export type AiToolName = z.output<typeof aiToolNameSchema>;
export type AiToolResult = z.output<typeof aiToolResultSchema>;
export type AiPlannerDecision = z.output<typeof aiPlannerDecisionSchema>;
export type AiPlannerInput = z.input<typeof aiPlannerInputSchema>;
export type AiToolExecutionInput = z.input<typeof aiToolExecutionInputSchema>;
export type AiApprovalSignal = z.input<typeof aiApprovalSignalSchema>;
export type AiOrchestratorInput = z.input<typeof aiOrchestratorInputSchema>;
export type AiWorkflowStatus = z.output<typeof aiWorkflowStatusSchema>;
export type AiOrchestratorOutput = z.output<typeof aiOrchestratorOutputSchema>;
