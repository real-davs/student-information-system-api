import z from 'zod';
import { student } from '../../../students/entities/student.entity.js';
import { term } from '../../../terms/entities/term.entity.js';

export const loadOverride = z
  .object({
    id: z.uuid(),
    studentId: z.uuid(),
    termId: z.uuid(),
    unitLimit: z.int(),
    reason: z.string(),
    approvedBy: z.uuid().describe('Who last set the limit.'),
    student: student.optional().describe('With `include=student`.'),
    term: term.optional().describe('With `include=term`.'),
  })
  .meta({ id: 'LoadOverride' });

export type LoadOverride = z.infer<typeof loadOverride>;
