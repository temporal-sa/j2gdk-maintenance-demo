import {
  entitySnapshotSchema,
  migrationTranslationSchema,
  type EntitySnapshot,
  type MigrationTranslation,
} from './schemas.js';

/**
 * Thin translation layer for policy/data version changes.
 *
 * This is intentionally separate from Temporal worker versioning. The worker code can roll
 * independently from the policy/data version an individual entity currently uses.
 */
const workOrderStateTranslations = {
  v1: {
    requested: 'submitted',
    'ready-for-dispatch': 'scheduled',
    'in-progress': 'dispatched',
    completed: 'closed',
    cancelled: 'cancelled',
  },
} as const;

export function computeVersionTable(dataVersion: string): string {
  // The demo pretends each data version has its own current-state table to make the migration
  // discussion concrete without needing a real database.
  return `entity_state_${dataVersion}`;
}

export function translateSnapshotForPolicyVersion({
  snapshot,
  toPolicyVersion,
}: {
  readonly snapshot: EntitySnapshot;
  readonly toPolicyVersion: string;
}): MigrationTranslation {
  const parsedSnapshot = entitySnapshotSchema.parse(snapshot);

  // Not every migration requires a state rewrite. Returning a no-op journal entry still gives the
  // caller a consistent explanation of what happened.
  if (parsedSnapshot.policyId !== 'work-order' || toPolicyVersion !== 'v2') {
    return migrationTranslationSchema.parse({
      entityId: parsedSnapshot.entityId,
      entityType: parsedSnapshot.entityType,
      policyId: parsedSnapshot.policyId,
      previousState: parsedSnapshot.state,
      translatedState: parsedSnapshot.state,
      fromPolicyVersion: parsedSnapshot.policyVersion,
      toPolicyVersion,
      dataVersion: parsedSnapshot.dataVersion,
      currentPointerTable: computeVersionTable(parsedSnapshot.dataVersion),
      journal: [
        `No translation rules were required for ${parsedSnapshot.policyId}@${toPolicyVersion}.`,
      ],
    });
  }

  // One explicit map is enough to teach the translation pattern in a starter repo.
  const translatedState =
    workOrderStateTranslations.v1[
      parsedSnapshot.state as keyof typeof workOrderStateTranslations.v1
    ];

  if (!translatedState) {
    throw new Error(
      `No translation rule exists for state "${parsedSnapshot.state}" to ${toPolicyVersion}`
    );
  }

  return migrationTranslationSchema.parse({
    entityId: parsedSnapshot.entityId,
    entityType: parsedSnapshot.entityType,
    policyId: parsedSnapshot.policyId,
    previousState: parsedSnapshot.state,
    translatedState,
    fromPolicyVersion: parsedSnapshot.policyVersion,
    toPolicyVersion,
    dataVersion: 'v2',
    currentPointerTable: computeVersionTable('v2'),
    journal: [
      `Translated ${parsedSnapshot.policyId} state ${parsedSnapshot.state} -> ${translatedState}.`,
      'Advanced the current-state pointer to the versioned v2 table.',
    ],
  });
}
