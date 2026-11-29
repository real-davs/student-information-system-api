import z from 'zod';

export const applicationStatus = {
  Draft: 'draft',
  Submitted: 'submitted',
  UnderReview: 'under-review',
  Admitted: 'admitted',
  Waitlisted: 'waitlisted',
  Rejected: 'rejected',
} as const;

const ApplicationStatusEnum = z.enum(applicationStatus);

export type ApplicationStatusEnum = z.infer<typeof ApplicationStatusEnum>;
