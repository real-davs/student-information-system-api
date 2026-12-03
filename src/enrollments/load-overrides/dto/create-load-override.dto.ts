import z from 'zod';
import { UNIT_LIMIT_CEILING } from '../../../terms/unit-limit.js';

export const createLoadOverrideSchema = z.object({
  studentId: z.uuid(),
  termId: z.uuid(),
  unitLimit: z.int().min(1).max(UNIT_LIMIT_CEILING),
  reason: z.string().trim().min(1).max(255),
});

export type CreateLoadOverrideDto = z.infer<typeof createLoadOverrideSchema>;
