import z from 'zod';
import { applicationFields } from './application-fields.js';

export const createApplicationSchema = z.object({
  ...applicationFields,
  /**
   * For a registrar creating a draft for an applicant. Ignored from anyone who
   * can't: their application goes under their own profile.
   */
  applicantId: z.uuid().optional(),
});

export type CreateApplicationDto = z.infer<typeof createApplicationSchema>;
