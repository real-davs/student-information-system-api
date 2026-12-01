import z from 'zod';

/** Submitting records the applicant's consent, so it must be given explicitly. */
export const submitApplicationSchema = z.object({
  consent: z.literal(true),
});

export type SubmitApplicationDto = z.infer<typeof submitApplicationSchema>;
