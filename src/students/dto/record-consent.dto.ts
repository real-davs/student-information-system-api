import z from 'zod';

/** The privacy notice version the student consented to: it must be the current one. */
export const recordConsentSchema = z.object({
  version: z.string().trim().min(1).max(50),
});

export type RecordConsentDto = z.infer<typeof recordConsentSchema>;
