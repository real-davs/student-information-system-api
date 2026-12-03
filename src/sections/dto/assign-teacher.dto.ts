import z from 'zod';

export const assignTeacherSchema = z.object({
  teacherId: z.uuid().nullable().describe('Null clears the teacher.'),
});

export type AssignTeacherDto = z.infer<typeof assignTeacherSchema>;
