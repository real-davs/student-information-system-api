import type { applicationDecisions } from '../../database/schemas/applications/application-decision.js';
import type { Decision } from './entities/decision.entity.js';

export const toDecision = ({
  id,
  applicationId,
  decision,
  reason,
  decidedBy,
  decidedAt,
}: typeof applicationDecisions.$inferSelect): Decision => ({
  id,
  applicationId,
  decision,
  reason,
  decidedBy,
  decidedAt: decidedAt.toISOString(),
});
