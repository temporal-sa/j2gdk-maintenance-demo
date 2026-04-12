import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  policyDefinitionSchema,
  type PolicyDefinition,
  type SideEffectActionType,
} from './schemas.js';

/**
 * Policy registry for the demo.
 *
 * Policies are loaded in normal Node.js code at module initialization time. Workflow code never
 * reaches into the filesystem directly; it only works with parsed in-memory data.
 */
const policiesDirectory = fileURLToPath(new URL('./policies', import.meta.url));

function loadPolicyFile(fileName: string): PolicyDefinition {
  // Validate JSON immediately so bad policy edits fail fast during startup.
  const filePath = join(policiesDirectory, fileName);
  const contents = readFileSync(filePath, 'utf8');
  return policyDefinitionSchema.parse(JSON.parse(contents) as unknown);
}

const policyDefinitions = [
  loadPolicyFile('work-order.v1.json'),
  loadPolicyFile('work-order.v2.json'),
  loadPolicyFile('service-request.v1.json'),
] as const;

// Registry key format is `<policyId>:<version>` so workflows can explicitly pin a policy version.
const policiesByKey = new Map(
  policyDefinitions.map((definition) => [
    `${definition.policyId}:${definition.version}`,
    definition,
  ])
);

export function getPolicyDefinition(policyId: string, version: string): PolicyDefinition {
  // An unknown policy version is a deployment/config problem, not a business-level "no match".
  const definition = policiesByKey.get(`${policyId}:${version}`);

  if (!definition) {
    throw new Error(`Unknown policy definition ${policyId}@${version}`);
  }

  return definition;
}

export function listPolicyDefinitions(): readonly PolicyDefinition[] {
  return policyDefinitions;
}

export function isTerminalState(policyId: string, version: string, state: string): boolean {
  return getPolicyDefinition(policyId, version).terminalStates.includes(state);
}

export function describeSideEffects(actions: readonly SideEffectActionType[]): string {
  // Small helper used by the CLI and tests to print side-effect plans in plain language.
  if (actions.length === 0) {
    return 'No side effects were configured for this transition.';
  }

  return `Configured side effects: ${actions.join(', ')}`;
}
