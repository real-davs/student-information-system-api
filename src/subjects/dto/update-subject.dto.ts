import z from 'zod';
import { subjectFields } from './create-subject.dto.js';

// The units total is checked against the stored values by the repository.
export const updateSubjectSchema = subjectFields.partial();

export type UpdateSubjectDto = z.infer<typeof updateSubjectSchema>;
