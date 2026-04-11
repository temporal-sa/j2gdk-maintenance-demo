import {
  ApplicationFailure,
  condition,
  defineQuery,
  defineSignal,
  proxyActivities,
  setHandler,
} from '@temporalio/workflow';

import { defaultActivityRetryPolicy } from '../../../lib/temporal/retries.js';
import type * as activities from './activities.js';
import {
  aiApprovalSignalSchema,
  aiOrchestratorInputSchema,
  aiOrchestratorOutputSchema,
  aiWorkflowStatusSchema,
  type AiApprovalSignal,
  type AiOrchestratorInput,
  type AiOrchestratorOutput,
  type AiToolResult,
  type AiWorkflowStatus,
} from './schemas.js';

const { planAiStep, executeAiTool } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  retry: defaultActivityRetryPolicy,
});

export const aiApprovalSignal = defineSignal<[AiApprovalSignal]>('aiApproval');
export const aiWorkflowStatusQuery = defineQuery<AiWorkflowStatus>('aiWorkflowStatus');

export async function aiOrchestratorWorkflow(
  rawInput: AiOrchestratorInput
): Promise<AiOrchestratorOutput> {
  const input = aiOrchestratorInputSchema.parse(rawInput);
  let steps = 0;
  let latestDecision: string | null = null;
  let toolResults: AiToolResult[] = [];
  let status: AiWorkflowStatus['status'] = 'planning';
  let approvalDecision: AiApprovalSignal | null = null;
  const readApprovalDecision = (): AiApprovalSignal | null => approvalDecision;

  setHandler(aiApprovalSignal, (signal) => {
    approvalDecision = aiApprovalSignalSchema.parse(signal);
    latestDecision = approvalDecision.approved
      ? `Approved by ${approvalDecision.reviewedBy}`
      : `Rejected by ${approvalDecision.reviewedBy}`;
    status = approvalDecision.approved ? 'planning' : 'rejected';
  });

  setHandler(aiWorkflowStatusQuery, () =>
    aiWorkflowStatusSchema.parse({
      status,
      steps,
      pendingApproval: status === 'awaiting-approval',
      latestDecision,
      toolResults,
    })
  );

  for (let step = 1; step <= input.maxSteps; step += 1) {
    steps = step;

    const currentApprovalDecision = readApprovalDecision();

    if (currentApprovalDecision && !currentApprovalDecision.approved) {
      return aiOrchestratorOutputSchema.parse({
        status: 'rejected',
        answer:
          currentApprovalDecision.comment ??
          'The human reviewer rejected the response before delivery.',
        steps,
        toolResults,
        approvalRequested: true,
        approved: false,
      });
    }

    const approvalState =
      currentApprovalDecision == null
        ? 'pending'
        : currentApprovalDecision.approved
          ? 'approved'
          : 'rejected';

    const decision = await planAiStep({
      prompt: input.prompt,
      systemPrompt: input.systemPrompt,
      step,
      maxSteps: input.maxSteps,
      requireApproval: input.requireApproval,
      approvalState,
      availableTools: input.availableTools,
      knowledgeBaseTopic: input.knowledgeBaseTopic,
      toolResults,
    });

    latestDecision = decision.kind;

    if (decision.kind === 'tool') {
      status = 'running-tool';
      const result = await executeAiTool({
        toolName: decision.toolName,
        input: decision.input,
      });
      toolResults = [...toolResults, result];
      status = 'planning';
      continue;
    }

    if (decision.kind === 'approval') {
      status = 'awaiting-approval';
      latestDecision = decision.reason;

      const approvalArrived = await condition(
        () => approvalDecision !== null,
        `${input.approvalTimeoutMs}ms`
      );

      if (!approvalArrived) {
        return aiOrchestratorOutputSchema.parse({
          status: 'awaiting-approval',
          answer: decision.suggestedResponse,
          steps,
          toolResults,
          approvalRequested: true,
          approved: null,
        });
      }

      const resolvedApprovalDecision = readApprovalDecision();

      if (!resolvedApprovalDecision?.approved) {
        return aiOrchestratorOutputSchema.parse({
          status: 'rejected',
          answer:
            resolvedApprovalDecision?.comment ??
            'The human reviewer rejected the response before delivery.',
          steps,
          toolResults,
          approvalRequested: true,
          approved: false,
        });
      }

      status = 'planning';
      continue;
    }

    status = 'completed';
    return aiOrchestratorOutputSchema.parse({
      status: 'completed',
      answer: decision.answer,
      steps,
      toolResults,
      approvalRequested: input.requireApproval,
      approved: input.requireApproval ? true : null,
    });
  }

  throw ApplicationFailure.create({
    message: `AI workflow exceeded ${input.maxSteps} planning steps`,
    type: 'AiWorkflowStepLimitExceeded',
    nonRetryable: true,
  });
}
