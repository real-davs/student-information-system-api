import z from 'zod';
import { applicationStatus } from './application-status.js';

/** The statuses a decision can give an application. */
export const applicationDecision = {
  Admitted: applicationStatus.Admitted,
  Waitlisted: applicationStatus.Waitlisted,
  Rejected: applicationStatus.Rejected,
} as const;

const ApplicationDecisionEnum = z.enum(applicationDecision);

export type ApplicationDecisionEnum = z.infer<typeof ApplicationDecisionEnum>;
