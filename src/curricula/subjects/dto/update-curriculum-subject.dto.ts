import z from 'zod';
import { curriculumSubjectPlacement } from './create-curriculum-subject.dto.js';

// The subject itself doesn't change: remove it and add the other one.
export const updateCurriculumSubjectSchema = curriculumSubjectPlacement.partial();

export type UpdateCurriculumSubjectDto = z.infer<typeof updateCurriculumSubjectSchema>;
