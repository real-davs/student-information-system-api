import z from 'zod';
import { normalizeGrade } from '../grade-scale.js';

const MESSAGE = 'Must be a grade with at most two decimals';

// Whether the scale allows it, the repository checks.
const gradeSchema = z
  .union([z.string().trim(), z.number()], MESSAGE)
  .refine((grade) => /^\d{1,3}(\.\d{1,2})?$/.test(String(grade)), { error: MESSAGE, abort: true })
  .transform(normalizeGrade);

const rowSchema = z
  .object({
    enrollmentId: z.uuid(),
    grade: gradeSchema.optional(),
    incomplete: z.literal(true).optional(),
  })
  .refine(({ grade, incomplete }) => (grade === undefined) !== (incomplete === undefined), {
    message: 'Send a grade or `incomplete: true`, not both',
    path: ['grade'],
  })
  // A null grade is an incomplete.
  .transform(({ enrollmentId, grade }) => ({ enrollmentId, grade: grade ?? null }));

export const saveGradesSchema = z.object({
  grades: z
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

export type SaveGradesDto = z.infer<typeof saveGradesSchema>;
