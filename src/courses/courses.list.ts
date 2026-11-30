import { eq, isNotNull, isNull, sql } from 'drizzle-orm';
import z from 'zod';
import { courses } from '../database/schemas/catalog/course.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /courses`. */
export const coursesList = defineList({
  sort: {
    code: courses.code,
    name: courses.name,
    createdAt: courses.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: courses.id,
  filter: {
    departmentId: filterBy(z.uuid(), (id) => eq(courses.departmentId, id)),
    // Case-insensitive.
    code: filterBy(
      z.string().trim().min(1),
      (code) => sql`lower(${courses.code}) = lower(${code})`,
    ),
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    name: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${courses.name}), lower(${part})) > 0`,
    ),
    status: filterBy(z.enum(['active', 'deactivated']), (status) =>
      status === 'active' ? isNull(courses.deactivatedAt) : isNotNull(courses.deactivatedAt),
    ),
  },
  trashed: { table: courses, allowed: (caller) => can(caller, 'courses.restore') },
});
