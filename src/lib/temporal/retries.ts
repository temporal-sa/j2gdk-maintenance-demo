import type { RetryPolicy } from '@temporalio/common';

export const defaultActivityRetryPolicy = {
  initialInterval: '1s',
  maximumInterval: '15s',
  backoffCoefficient: 2,
  maximumAttempts: 4,
} satisfies RetryPolicy;

export const fastActivityRetryPolicy = {
  initialInterval: '250ms',
  maximumInterval: '1s',
  backoffCoefficient: 1.5,
  maximumAttempts: 3,
} satisfies RetryPolicy;
