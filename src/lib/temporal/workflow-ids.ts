import { randomUUID } from 'node:crypto';

export function makeWorkflowId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
