import {
  httpActivityOutputSchema,
  httpWorkflowInputSchema,
  type HttpActivityOutput,
  type HttpWorkflowInput,
} from './schemas.js';

export async function fetchUrl(rawInput: HttpWorkflowInput): Promise<HttpActivityOutput> {
  const input = httpWorkflowInputSchema.parse(rawInput);
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    console.info(`Fetching URL ${input.url}`);

    const response = await fetch(input.url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'temporal-typescript-ai-template/0.1.0',
      },
    });

    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(`HTTP request failed with status ${response.status}`);
    }

    return httpActivityOutputSchema.parse({
      responseText,
      statusCode: response.status,
      contentType: response.headers.get('content-type'),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`HTTP request timed out after ${input.timeoutMs}ms`);
    }

    throw error;
  } finally {
    clearTimeout(timeoutHandle);
  }
}
