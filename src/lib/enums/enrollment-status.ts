import z from 'zod';

/** An enrollment is never deleted: leaving the section makes it dropped. */
export const enrollmentStatus = {
  Enrolled: 'enrolled',
  Dropped: 'dropped',
} as const;

export const EnrollmentStatusEnum = z.enum(enrollmentStatus);

export type EnrollmentStatusEnum = z.infer<typeof EnrollmentStatusEnum>;
