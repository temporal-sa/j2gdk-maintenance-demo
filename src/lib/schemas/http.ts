import { z } from 'zod';

export const httpWorkflowInputSchema = z.object({
  url: z.string().url(),
  timeoutMs: z.coerce.number().int().positive().max(60_000).default(3_000),
});

export const httpActivityOutputSchema = z.object({
  responseText: z.string(),
  statusCode: z.number().int().min(100).max(599),
  contentType: z.string().nullable(),
});

export const httpWorkflowOutputSchema = z.object({
  url: z.string().url(),
  responseText: z.string(),
  statusCode: z.number().int().min(100).max(599),
  contentType: z.string().nullable(),
});

export type HttpWorkflowInput = z.input<typeof httpWorkflowInputSchema>;
export type HttpActivityOutput = z.output<typeof httpActivityOutputSchema>;
export type HttpWorkflowOutput = z.output<typeof httpWorkflowOutputSchema>;
