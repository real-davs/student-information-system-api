import z from 'zod';

/** Each is also the status the review gives the student's requirement. */
export const requirementReviewDecision = {
  Approved: 'approved',
  Rejected: 'rejected',
  Waived: 'waived',
} as const;

const RequirementReviewDecisionEnum = z.enum(requirementReviewDecision);

export type RequirementReviewDecisionEnum = z.infer<typeof RequirementReviewDecisionEnum>;
