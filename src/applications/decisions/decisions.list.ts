import { applicationDecisions } from '../../database/schemas/applications/application-decision.js';
import { defineList } from '../../lib/list-query.js';

/** `GET /applications/:id/decisions`: one application's, newest first. */
export const decisionsList = defineList({
  sort: { decidedAt: applicationDecisions.decidedAt },
  defaultSort: '-decidedAt',
  tiebreaker: applicationDecisions.id,
});
