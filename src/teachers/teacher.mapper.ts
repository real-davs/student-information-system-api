import type { teachers } from '../database/schemas/catalog/teacher.js';
import type { users } from '../database/schemas/users/user.js';
import type { Teacher } from './entities/teacher.entity.js';

export type TeacherRow = typeof teachers.$inferSelect;

/** The account columns a teacher's response shows. */
export type TeacherAccount = Pick<typeof users.$inferSelect, 'name' | 'email' | 'deactivatedAt'>;

export const toTeacher = (
  {
    id,
    userId,
    firstName,
    middleName,
    lastName,
    suffix,
    departmentId,
    employeeNumber,
    position,
    deletedAt,
  }: TeacherRow,
  { name, email, deactivatedAt }: TeacherAccount,
): Teacher => ({
  id,
  userId,
  firstName,
  middleName,
  lastName,
  suffix,
  name,
  email,
  departmentId,
  employeeNumber,
  position,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});
