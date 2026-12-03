import z from 'zod';
import { createLoadOverrideSchema } from './create-load-override.dto.js';

// Both are required: a changed limit needs its own reason. The student and term are fixed.
export const updateLoadOverrideSchema = createLoadOverrideSchema.pick({
  unitLimit: true,
  reason: true,
});

export type UpdateLoadOverrideDto = z.infer<typeof updateLoadOverrideSchema>;
