import z from 'zod';
import { applicationDecision } from '../../../lib/enums/application-decision.js';

const reason = z.string().trim().min(1).max(1000);

/** Only a rejection needs a reason. The application and decider come from the route and session. */
export const createDecisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.enum([applicationDecision.Admitted, applicationDecision.Waitlisted]),
    reason: reason.optional(),
  }),
  z.object({ decision: z.literal(applicationDecision.Rejected), reason }),
]);

export type CreateDecisionDto = z.infer<typeof createDecisionSchema>;
