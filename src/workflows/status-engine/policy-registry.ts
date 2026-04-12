import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  policyDefinitionSchema,
  type PolicyDefinition,
  type SideEffectActionType,
} from './schemas.js';

const policiesDirectory = fileURLToPath(new URL('./policies', import.meta.url));

function loadPolicyFile(fileName: string): PolicyDefinition {
  const filePath = join(policiesDirectory, fileName);
  const contents = readFileSync(filePath, 'utf8');
  return policyDefinitionSchema.parse(JSON.parse(contents) as unknown);
}

const policyDefinitions = [
  loadPolicyFile('work-order.v1.json'),
  loadPolicyFile('work-order.v2.json'),
  loadPolicyFile('service-request.v1.json'),
] as const;

const policiesByKey = new Map(
  policyDefinitions.map((definition) => [
    `${definition.policyId}:${definition.version}`,
    definition,
  ])
);

export function getPolicyDefinition(policyId: string, version: string): PolicyDefinition {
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
  if (actions.length === 0) {
    return 'No side effects were configured for this transition.';
  }

  return `Configured side effects: ${actions.join(', ')}`;
}
