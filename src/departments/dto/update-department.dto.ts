import z from 'zod';
import { createDepartmentSchema } from './create-department.dto.js';

// The head changes only through assign-head (T11).
export const updateDepartmentSchema = createDepartmentSchema.partial();

export type UpdateDepartmentDto = z.infer<typeof updateDepartmentSchema>;
