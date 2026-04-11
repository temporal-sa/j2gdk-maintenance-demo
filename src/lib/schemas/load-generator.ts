import { z } from 'zod';

export const loadGeneratorProgressSchema = z.object({
  completedBursts: z.number().int().nonnegative().default(0),
  totalActivitiesExecuted: z.number().int().nonnegative().default(0),
});

export const generateLoadWorkflowInputSchema = z.object({
  activitiesPerBurst: z.coerce.number().int().positive().max(250).default(10),
  targetBursts: z.coerce.number().int().positive().max(50).default(3),
  burstsPerRun: z.coerce.number().int().positive().max(10).default(2),
  burstIntervalMs: z.coerce.number().int().positive().max(60_000).default(1_000),
  progress: loadGeneratorProgressSchema.default(() => ({
    completedBursts: 0,
    totalActivitiesExecuted: 0,
  })),
});

export const noopActivityInputSchema = z.object({
  message: z.string().min(1).default('ping'),
});

export const noopActivityOutputSchema = z.object({
  message: z.string(),
  processedAt: z.string(),
});

export const loadGeneratorWorkflowOutputSchema = z.object({
  completedBursts: z.number().int().nonnegative(),
  totalActivitiesExecuted: z.number().int().nonnegative(),
  lastBurstSize: z.number().int().nonnegative(),
});

export type LoadGeneratorProgress = z.output<typeof loadGeneratorProgressSchema>;
export type GenerateLoadWorkflowInput = z.input<typeof generateLoadWorkflowInputSchema>;
export type NoopActivityInput = z.input<typeof noopActivityInputSchema>;
export type NoopActivityOutput = z.output<typeof noopActivityOutputSchema>;
export type LoadGeneratorWorkflowOutput = z.output<typeof loadGeneratorWorkflowOutputSchema>;
