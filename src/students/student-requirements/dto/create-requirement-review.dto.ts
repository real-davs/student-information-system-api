import z from 'zod';
import { requirementReviewDecision } from '../../../lib/enums/requirement-review-decision.js';

/** A waiver says why, so it needs remarks. */
export const createRequirementReviewSchema = z
  .object({
    decision: z.enum(requirementReviewDecision),
    remarks: z.string().trim().min(1).max(1000).nullish(),
  })
  .refine((body) => body.decision !== requirementReviewDecision.Waived || body.remarks, {
    path: ['remarks'],
    message: 'Say why the requirement is waived',
  });

export type CreateRequirementReviewDto = z.infer<typeof createRequirementReviewSchema>;
