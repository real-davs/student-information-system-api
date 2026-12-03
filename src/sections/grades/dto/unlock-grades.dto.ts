import z from 'zod';

export const unlockGradesSchema = z.object({
  reason: z.string().trim().min(1).max(255),
});

export type UnlockGradesDto = z.infer<typeof unlockGradesSchema>;
