import z from 'zod';
import { createRequirementSchema } from './create-requirement.dto.js';

export const updateRequirementSchema = createRequirementSchema.partial();

export type UpdateRequirementDto = z.infer<typeof updateRequirementSchema>;
