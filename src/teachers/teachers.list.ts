import { eq, isNotNull, isNull, sql } from 'drizzle-orm';
import z from 'zod';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { users } from '../database/schemas/users/user.js';
import { teacherPosition } from '../lib/enums/teacher-position.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /teachers`. The repository joins each teacher's account, for the name, email and status. */
export const teachersList = defineList({
  sort: {
    employeeNumber: teachers.employeeNumber,
    lastName: teachers.lastName,
    firstName: teachers.firstName,
    createdAt: teachers.createdAt,
  },
  defaultSort: 'employeeNumber',
  tiebreaker: teachers.id,
  filter: {
    departmentId: filterBy(z.uuid(), (id) => eq(teachers.departmentId, id)),
    position: filterBy(z.enum(teacherPosition), (held) => eq(teachers.position, held)),
    // Case-insensitive.
    employeeNumber: filterBy(
      z.string().trim().min(1),
      (number) => sql`lower(${teachers.employeeNumber}) = lower(${number})`,
    ),
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    name: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${users.name}), lower(${part})) > 0`,
    ),
    email: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${users.email}), lower(${part})) > 0`,
    ),
    status: filterBy(z.enum(['active', 'deactivated']), (status) =>
      status === 'active' ? isNull(users.deactivatedAt) : isNotNull(users.deactivatedAt),
    ),
  },
  trashed: { table: teachers, allowed: (caller) => can(caller, 'teachers.restore') },
});
