import {
  entitySnapshotSchema,
  migrationTranslationSchema,
  type EntitySnapshot,
  type MigrationTranslation,
} from './schemas.js';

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
