import z from 'zod';

export const createEnrollmentSchema = z.object({
  studentId: z.uuid(),
  sectionId: z.uuid(),
  reason: z.string().trim().min(1).max(255),
});

export type CreateEnrollmentDto = z.infer<typeof createEnrollmentSchema>;
