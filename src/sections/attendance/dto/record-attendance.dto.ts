import z from 'zod';
import { AttendanceStatusEnum } from '../../../lib/enums/attendance-status.js';

const rowSchema = z.object({
  enrollmentId: z.uuid(),
  status: AttendanceStatusEnum,
  remarks: z
    .string()
    .trim()
    .max(255)
    .nullish()
    .transform((remarks) => remarks || null)
    .describe('Left out, null or blank for none: a correction without it clears it.'),
});

export const recordAttendanceSchema = z.object({
  records: z
    .array(rowSchema)
    .min(1)
    .superRefine((rows, context) => {
      const seen = new Set<string>();
      for (const [index, { enrollmentId }] of rows.entries()) {
        if (seen.has(enrollmentId)) {
          context.addIssue({
            code: 'custom',
            message: 'Each enrollment may be sent once',
            path: [index, 'enrollmentId'],
          });
        }
        seen.add(enrollmentId);
      }
    }),
});

export type RecordAttendanceDto = z.infer<typeof recordAttendanceSchema>;
