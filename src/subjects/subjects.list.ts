import { eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import z from 'zod';
import { subjects } from '../database/schemas/catalog/subject.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /subjects`. */
export const subjectsList = defineList({
  sort: {
    code: subjects.code,
    title: subjects.title,
    units: subjects.units,
    createdAt: subjects.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: subjects.id,
  filter: {
    // The department's subjects and the shared ones.
    departmentId: filterBy(z.uuid(), (id) =>
      or(eq(subjects.departmentId, id), isNull(subjects.departmentId)),
    ),
    // Case-insensitive.
    code: filterBy(
      z.string().trim().min(1),
      (code) => sql`lower(${subjects.code}) = lower(${code})`,
    ),
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    title: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${subjects.title}), lower(${part})) > 0`,
    ),
    countsTowardLoad: filterBy(z.stringbool(), (counts) => eq(subjects.countsTowardLoad, counts)),
    status: filterBy(z.enum(['active', 'deactivated']), (status) =>
      status === 'active' ? isNull(subjects.deactivatedAt) : isNotNull(subjects.deactivatedAt),
    ),
  },
  trashed: { table: subjects, allowed: (caller) => can(caller, 'subjects.restore') },
});
