import z from 'zod';

/** Follows the latest upload or review. */
export const studentRequirementStatus = {
  Pending: 'pending',
  Submitted: 'submitted',
  Approved: 'approved',
  Rejected: 'rejected',
  Waived: 'waived',
} as const;

const StudentRequirementStatusEnum = z.enum(studentRequirementStatus);

export type StudentRequirementStatusEnum = z.infer<typeof StudentRequirementStatusEnum>;
