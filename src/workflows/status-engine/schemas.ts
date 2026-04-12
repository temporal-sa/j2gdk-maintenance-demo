/**
 * Workflow-local schema barrel.
 *
 * The implementation imports from `./schemas.js` so the package feels self-contained, while the
 * actual contracts still live in `src/lib/schemas/status-engine.ts` as the shared source of truth.
 */
export * from '../../lib/schemas/status-engine.js';
