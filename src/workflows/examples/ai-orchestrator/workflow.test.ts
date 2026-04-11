import type { TestWorkflowEnvironment } from '@temporalio/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createTimeSkippingTestEnvironment,
  makeTestTaskQueue,
  runWithTestWorker,
} from '../../../testing/temporal.js';
import { aiApprovalSignal, aiOrchestratorWorkflow, aiWorkflowStatusQuery } from './workflow.js';

describe('aiOrchestratorWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await createTimeSkippingTestEnvironment();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });

  it('retries transient tool failures and completes with a grounded answer', async () => {
    const taskQueue = makeTestTaskQueue('ai-orchestrator-retry');
    let toolAttempts = 0;

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        planAiStep: async ({ toolResults }: { readonly toolResults: readonly unknown[] }) =>
          toolResults.length === 0
            ? {
                kind: 'tool',
                toolName: 'lookupKnowledgeBase',
                input: {
                  topic: 'temporal',
                  prompt: 'Why use Temporal for AI?',
                },
                rationale: 'Ground the response first.',
              }
            : {
                kind: 'final',
                answer: 'Temporal keeps the AI orchestration durable.',
                rationale: 'Grounded by the tool result.',
              },
        executeAiTool: async () => {
          toolAttempts += 1;

          if (toolAttempts === 1) {
            throw new Error('transient tool failure');
          }

          return {
            toolName: 'lookupKnowledgeBase',
            output: 'Temporal persists workflow state.',
          };
        },
      },
      run: (client) =>
        client.workflow.execute(aiOrchestratorWorkflow, {
          args: [
            {
              prompt: 'Why use Temporal for AI?',
              requireApproval: false,
              maxSteps: 4,
              knowledgeBaseTopic: 'temporal',
              availableTools: ['lookupKnowledgeBase'],
            },
          ],
          workflowId: 'ai-orchestrator-retry-test',
          taskQueue,
        }),
    });

    expect(toolAttempts).toBe(2);
    expect(result).toEqual({
      status: 'completed',
      answer: 'Temporal keeps the AI orchestration durable.',
      steps: 2,
      toolResults: [
        {
          toolName: 'lookupKnowledgeBase',
          output: 'Temporal persists workflow state.',
        },
      ],
      approvalRequested: false,
      approved: null,
    });
  });

  it('supports a human approval signal before final delivery', async () => {
    const taskQueue = makeTestTaskQueue('ai-orchestrator-approval');

    const result = await runWithTestWorker({
      testEnv,
      taskQueue,
      activities: {
        planAiStep: async ({
          requireApproval,
          approvalState,
          toolResults,
        }: {
          readonly requireApproval: boolean;
          readonly approvalState: 'pending' | 'approved' | 'rejected';
          readonly toolResults: readonly unknown[];
        }) => {
          if (toolResults.length === 0) {
            return {
              kind: 'tool',
              toolName: 'lookupKnowledgeBase',
              input: {
                topic: 'temporal',
                prompt: 'Should I send the final answer?',
              },
              rationale: 'Ground the response first.',
            };
          }

          if (requireApproval && approvalState === 'pending') {
            return {
              kind: 'approval',
              reason: 'Human sign-off is required.',
              suggestedResponse: 'Waiting on reviewer approval.',
            };
          }

          return {
            kind: 'final',
            answer: 'Approved grounded response.',
            rationale: 'Approval received.',
          };
        },
        executeAiTool: async () => ({
          toolName: 'lookupKnowledgeBase',
          output: 'Temporal workflows can wait for signals.',
        }),
      },
      run: async (client) => {
        const handle = await client.workflow.start(aiOrchestratorWorkflow, {
          args: [
            {
              prompt: 'Should I send the final answer?',
              requireApproval: true,
              maxSteps: 4,
              approvalTimeoutMs: 300_000,
              knowledgeBaseTopic: 'temporal',
              availableTools: ['lookupKnowledgeBase'],
            },
          ],
          workflowId: 'ai-orchestrator-approval-test',
          taskQueue,
        });

        let pendingApproval = false;

        for (let attempt = 0; attempt < 5; attempt += 1) {
          const status = await handle.query(aiWorkflowStatusQuery);

          if (status.pendingApproval) {
            pendingApproval = true;
            break;
          }

          await testEnv.sleep(1);
        }

        expect(pendingApproval).toBe(true);

        await handle.signal(aiApprovalSignal, {
          approved: true,
          reviewedBy: 'approver@example.com',
          comment: 'Looks good.',
        });

        return handle.result();
      },
    });

    expect(result).toEqual({
      status: 'completed',
      answer: 'Approved grounded response.',
      steps: 3,
      toolResults: [
        {
          toolName: 'lookupKnowledgeBase',
          output: 'Temporal workflows can wait for signals.',
        },
      ],
      approvalRequested: true,
      approved: true,
    });
  });
});
