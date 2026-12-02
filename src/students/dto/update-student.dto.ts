import z from 'zod';
import { studentStatus } from '../../lib/enums/student-status.js';
import { yearLevel } from '../../lib/enums/year-level.js';

/** Only these: the student number, course and admission year never change here. */
export const updateStudentSchema = z.object({
  yearLevel: z.enum(yearLevel).optional(),
  status: z.enum(studentStatus).optional(),
});

export type UpdateStudentDto = z.infer<typeof updateStudentSchema>;
