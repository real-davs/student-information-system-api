import z from 'zod';
import { applicationDecision } from '../../../lib/enums/application-decision.js';
import { student } from '../../../students/entities/student.entity.js';

export const decision = z
  .object({
    id: z.uuid(),
    applicationId: z.uuid(),
    decision: z.enum(applicationDecision),
    /** Internal: applicants never see it. */
    reason: z.string().max(1000).nullable(),
    decidedBy: z.uuid(),
    decidedAt: z.iso.datetime(),
  })
  .meta({ id: 'ApplicationDecision' });

export type Decision = z.infer<typeof decision>;

/** What `POST` returns: the decision and, on an admission, the new student. */
export const decisionResult = decision
  .extend({ student: student.optional().describe('On an admission.') })
  .meta({ id: 'ApplicationDecisionResult' });

export type DecisionResult = z.infer<typeof decisionResult>;
