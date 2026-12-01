import z from 'zod';
import { applicationStatus } from '../../lib/enums/application-status.js';

/**
 * Decisions only, until `POST /applications/:id/decisions` replaces this (T18).
 * Review starts through `POST /applications/:id/start-review`.
 */
export const changeApplicationStatusSchema = z.object({
  status: z.enum([
    applicationStatus.Admitted,
    applicationStatus.Waitlisted,
    applicationStatus.Rejected,
  ]),
});

export type ChangeApplicationStatusDto = z.infer<typeof changeApplicationStatusSchema>;
