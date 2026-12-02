import z from 'zod';

export const admissionsSummaryQuerySchema = z.strictObject({
  weeks: z.coerce
    .number()
    .int()
    .min(1)
    .max(26)
    .default(6)
    .describe('How many full weeks of submissions to count.'),
});

export type AdmissionsSummaryQueryDto = z.infer<typeof admissionsSummaryQuerySchema>;
