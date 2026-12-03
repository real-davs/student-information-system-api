import z from 'zod';
import { studentRequirementStatus } from '../../../lib/enums/student-requirement-status.js';

/** An approved or waived item isn't missing. */
const missingItemStatus = z.enum([
  studentRequirementStatus.Pending,
  studentRequirementStatus.Submitted,
  studentRequirementStatus.Rejected,
  'not-assigned',
]);

export const enrollmentStatus = z
  .object({
    cleared: z.boolean(),
    missing: z
      .array(z.string())
      .describe('`requirement:<code>` for each missing item, by code, then `consent`.'),
    requirements: z
      .array(
        z.object({
          code: z.string(),
          name: z.string(),
          status: missingItemStatus.describe(
            '`not-assigned` when the student has no row for the item.',
          ),
        }),
      )
      .describe('The missing items only, by code.'),
    consent: z.object({
      requiredVersion: z.string().describe('The current privacy notice version.'),
      givenVersion: z.string().nullable(),
    }),
  })
  .meta({ id: 'EnrollmentStatus' });

export type EnrollmentStatus = z.infer<typeof enrollmentStatus>;
