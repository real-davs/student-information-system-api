import z from 'zod';
import { createCurriculumSchema } from './create-curriculum.dto.js';

export const updateCurriculumSchema = createCurriculumSchema.partial();

export type UpdateCurriculumDto = z.infer<typeof updateCurriculumSchema>;
