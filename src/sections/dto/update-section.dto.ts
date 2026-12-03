import z from 'zod';
import { createSectionSchema } from './create-section.dto.js';

// The term and subject are fixed, and the teacher changes through assign-teacher.
export const updateSectionSchema = createSectionSchema
  .pick({ code: true, capacity: true, schedules: true })
  .partial();

export type UpdateSectionDto = z.infer<typeof updateSectionSchema>;
