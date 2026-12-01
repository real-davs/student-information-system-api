import z from 'zod';
import { teacherPosition } from '../../lib/enums/teacher-position.js';

export const teacher = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    firstName: z.string(),
    middleName: z.string().nullable(),
    lastName: z.string(),
    suffix: z.string().nullable(),
    /** The account's full name, built from the parts. */
    name: z.string(),
    /** The account's email, which the teacher signs in with. */
    email: z.email(),
    departmentId: z.uuid(),
    employeeNumber: z.string(),
    /** Null means regular faculty. */
    position: z.enum(teacherPosition).nullable(),
    /** The account's: a deactivated teacher can't sign in. */
    deactivatedAt: z.iso.datetime().nullable(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Teacher' });

export type Teacher = z.infer<typeof teacher>;
