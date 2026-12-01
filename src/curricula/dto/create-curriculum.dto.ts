import z from 'zod';

export const createCurriculumSchema = z.object({
  /** An active course. */
  courseId: z.uuid(),
  intakeSchoolYear: z.int().min(2000).max(2100),
});

export type CreateCurriculumDto = z.infer<typeof createCurriculumSchema>;
