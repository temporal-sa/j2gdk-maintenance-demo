import {
  noopActivityInputSchema,
  noopActivityOutputSchema,
  type NoopActivityInput,
  type NoopActivityOutput,
} from './schemas.js';

export async function noopActivity(rawInput: NoopActivityInput): Promise<NoopActivityOutput> {
  const input = noopActivityInputSchema.parse(rawInput);
  console.info(`Processing load-generator message "${input.message}"`);

  return noopActivityOutputSchema.parse({
    message: `processed: ${input.message}`,
    processedAt: new Date().toISOString(),
  });
}
