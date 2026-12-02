import z from 'zod';
import { requirementReviewDecision } from '../../../lib/enums/requirement-review-decision.js';

export const requirementReview = z
  .object({
    id: z.uuid(),
    studentRequirementId: z.uuid(),
    decision: z.enum(requirementReviewDecision),
    /** Always set for a waiver. */
    remarks: z.string().max(1000).nullable(),
    reviewedBy: z.uuid(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'RequirementReview' });

export type RequirementReview = z.infer<typeof requirementReview>;
