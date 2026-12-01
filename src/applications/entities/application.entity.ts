import z from 'zod';
import { applicationStatus } from '../../lib/enums/application-status.js';

export const application = z
  .object({
    id: z.uuid(),
    applicantId: z.uuid(),
    courseId: z.uuid(),
    intakeSchoolYear: z.int32(),
    status: z.enum(applicationStatus),
    lastCompletedStep: z.int32(),
    submittedAt: z.iso.datetime().nullable(),
    /** When the applicant consented, by submitting. */
    consentGivenAt: z.iso.datetime().nullable(),
    /** The id of the user who created it: the applicant, or a registrar. */
    createdBy: z.uuid(),
    createdAt: z.iso.datetime(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Application' });

export type Application = z.infer<typeof application>;
