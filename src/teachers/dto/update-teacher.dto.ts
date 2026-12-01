import z from 'zod';
import { createTeacherSchema } from './create-teacher.dto.js';

// The name parts are stored, so any one can change alone; the account's name is
// rebuilt from them.
export const updateTeacherSchema = createTeacherSchema.partial();

export type UpdateTeacherDto = z.infer<typeof updateTeacherSchema>;
