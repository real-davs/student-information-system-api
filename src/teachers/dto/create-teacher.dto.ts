import z from 'zod';
import { teacherPosition } from '../../lib/enums/teacher-position.js';
import { namePartsSchema } from '../../lib/utils.js';

/**
 * Creates the account too, with no password: the welcome email's link sets one.
 * `department-head` is refused here (`use-assign-head`): assign-head sets it.
 */
export const createTeacherSchema = namePartsSchema.extend({
  email: z.email(),
  departmentId: z.uuid(),
  employeeNumber: z.string().trim().min(1).max(50),
  position: z.enum(teacherPosition).nullish(),
});

export type CreateTeacherDto = z.infer<typeof createTeacherSchema>;
