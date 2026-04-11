import { describe, expect, it } from 'vitest';

import { executeAiTool, planAiStep } from './activities.js';

describe('AI orchestrator activities', () => {
  it('requests a tool call before drafting a response', async () => {
    const decision = await planAiStep({
      prompt: 'Explain Temporal',
      systemPrompt: 'Be concise.',
      step: 1,
      maxSteps: 4,
      requireApproval: false,
      approvalState: 'pending',
      availableTools: ['lookupKnowledgeBase'],
      knowledgeBaseTopic: 'temporal',
      toolResults: [],
    });

    expect(decision).toEqual({
      kind: 'tool',
      toolName: 'lookupKnowledgeBase',
      input: {
        topic: 'temporal',
        prompt: 'Explain Temporal',
      },
      rationale: 'Ground the final answer with knowledge-base context first.',
    });
  });

  it('requests approval once a grounded draft exists', async () => {
    const decision = await planAiStep({
      prompt: 'Ship the draft',
      systemPrompt: 'Be concise.',
      step: 2,
      maxSteps: 4,
      requireApproval: true,
      approvalState: 'pending',
      availableTools: ['lookupKnowledgeBase'],
      knowledgeBaseTopic: 'temporal',
      toolResults: [
        {
          toolName: 'lookupKnowledgeBase',
          output: 'Temporal retries activities automatically.',
        },
      ],
    });

    expect(decision.kind).toBe('approval');
  });

  it('returns a final answer once grounding is complete and no approval is needed', async () => {
    const decision = await planAiStep({
      prompt: 'Explain Temporal',
      systemPrompt: 'Be concise.',
      step: 2,
      maxSteps: 4,
      requireApproval: false,
      approvalState: 'approved',
      availableTools: ['lookupKnowledgeBase'],
      knowledgeBaseTopic: 'temporal',
      toolResults: [
        {
          toolName: 'lookupKnowledgeBase',
          output: 'Temporal preserves workflow state.',
        },
      ],
    });

    expect(decision).toEqual({
      kind: 'final',
      answer: 'Grounded answer for "Explain Temporal": Temporal preserves workflow state.',
      rationale: 'The answer is grounded in the retrieved context.',
    });
  });

  it('rejects malformed tool input with schema validation', async () => {
    await expect(
      executeAiTool({
        toolName: 'lookupKnowledgeBase',
        input: {
          prompt: 'Explain Temporal',
        },
      })
    ).rejects.toThrow();
  });

  it('uses fallback knowledge when a topic is not present in the mock provider', async () => {
    await expect(
      executeAiTool({
        toolName: 'lookupKnowledgeBase',
        input: {
          topic: 'unknown-topic',
          prompt: 'How should I structure the workflow?',
        },
      })
    ).resolves.toEqual({
      toolName: 'lookupKnowledgeBase',
      output:
        'Use Temporal activities for non-deterministic work and workflows for orchestration. Question: How should I structure the workflow?',
    });
  });
});
