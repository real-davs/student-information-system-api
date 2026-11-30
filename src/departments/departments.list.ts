import { isNotNull, isNull, sql } from 'drizzle-orm';
import z from 'zod';
import { departments } from '../database/schemas/catalog/department.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /departments`. */
export const departmentsList = defineList<'head'>({
  sort: {
    code: departments.code,
    name: departments.name,
    createdAt: departments.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: departments.id,
  filter: {
    // Case-insensitive.
    code: filterBy(
      z.string().trim().min(1),
      (code) => sql`lower(${departments.code}) = lower(${code})`,
    ),
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    name: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${departments.name}), lower(${part})) > 0`,
    ),
    status: filterBy(z.enum(['active', 'deactivated']), (status) =>
      status === 'active'
        ? isNull(departments.deactivatedAt)
        : isNotNull(departments.deactivatedAt),
    ),
  },
  include: { head: () => true },
  trashed: { table: departments, allowed: (caller) => can(caller, 'departments.restore') },
});
