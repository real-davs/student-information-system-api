import z from 'zod';

/** Another published version of the student's own course. The reason is kept in the history. */
export const changeCurriculumSchema = z.object({
  curriculumId: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
});

export type ChangeCurriculumDto = z.infer<typeof changeCurriculumSchema>;
