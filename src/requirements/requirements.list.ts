import { eq, isNotNull, isNull, sql } from 'drizzle-orm';
import z from 'zod';
import { requirements } from '../database/schemas/catalog/requirement.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /requirements`. */
export const requirementsList = defineList({
  sort: {
    code: requirements.code,
    name: requirements.name,
    createdAt: requirements.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: requirements.id,
  filter: {
    // Case-insensitive.
    code: filterBy(
      z.string().trim().min(1),
      (code) => sql`lower(${requirements.code}) = lower(${code})`,
    ),
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    name: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${requirements.name}), lower(${part})) > 0`,
    ),
    isRequired: filterBy(z.stringbool(), (required) => eq(requirements.isRequired, required)),
    status: filterBy(z.enum(['active', 'deactivated']), (status) =>
      status === 'active'
        ? isNull(requirements.deactivatedAt)
        : isNotNull(requirements.deactivatedAt),
    ),
  },
  trashed: { table: requirements, allowed: (caller) => can(caller, 'requirements.restore') },
});
