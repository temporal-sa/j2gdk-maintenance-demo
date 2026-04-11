import { z } from 'zod';

import {
  aiPlannerDecisionSchema,
  aiPlannerInputSchema,
  aiToolExecutionInputSchema,
  aiToolResultSchema,
  type AiPlannerDecision,
  type AiPlannerInput,
  type AiToolResult,
} from './schemas.js';

const lookupKnowledgeBaseInputSchema = z.object({
  topic: z.string().min(1),
  prompt: z.string().min(1),
});

const knowledgeBaseByTopic: Record<string, string> = {
  temporal:
    'Temporal persists workflow state durably, retries activities, and supports signals, queries, and versioning.',
  ai: 'Durable AI agents keep orchestration in workflows and model or tool calls inside activities.',
};

function buildGroundedAnswer(prompt: string, toolResults: readonly AiToolResult[]): string {
  const supportingContext = toolResults.map((result) => result.output).join(' ');
  return `Grounded answer for "${prompt}": ${supportingContext}`;
}

export async function planAiStep(rawInput: AiPlannerInput): Promise<AiPlannerDecision> {
  const input = aiPlannerInputSchema.parse(rawInput);
  console.info(`Planning AI step ${input.step} with approval=${input.approvalState}`);

  if (input.toolResults.length === 0 && input.availableTools.includes('lookupKnowledgeBase')) {
    return aiPlannerDecisionSchema.parse({
      kind: 'tool',
      toolName: 'lookupKnowledgeBase',
      input: {
        topic: input.knowledgeBaseTopic,
        prompt: input.prompt,
      },
      rationale: 'Ground the final answer with knowledge-base context first.',
    });
  }

  const draft = buildGroundedAnswer(input.prompt, input.toolResults);

  if (input.requireApproval && input.approvalState === 'pending') {
    return aiPlannerDecisionSchema.parse({
      kind: 'approval',
      reason: 'Human review is required before this answer can be delivered.',
      suggestedResponse: draft,
    });
  }

  return aiPlannerDecisionSchema.parse({
    kind: 'final',
    answer: draft,
    rationale: 'The answer is grounded in the retrieved context.',
  });
}

export async function executeAiTool(rawInput: unknown): Promise<AiToolResult> {
  const input = aiToolExecutionInputSchema.parse(rawInput);
  console.info(`Executing AI tool ${input.toolName}`);

  switch (input.toolName) {
    case 'lookupKnowledgeBase': {
      const parsedToolInput = lookupKnowledgeBaseInputSchema.parse(input.input);
      const kbEntry =
        knowledgeBaseByTopic[parsedToolInput.topic] ??
        'Use Temporal activities for non-deterministic work and workflows for orchestration.';

      return aiToolResultSchema.parse({
        toolName: 'lookupKnowledgeBase',
        output: `${kbEntry} Question: ${parsedToolInput.prompt}`,
      });
    }
  }
}
