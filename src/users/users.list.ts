import { and, eq, exists, isNotNull, isNull, sql } from 'drizzle-orm';
import z from 'zod';
import { userRoles } from '../database/schemas/users/user-roles.js';
import { users } from '../database/schemas/users/user.js';
import { role } from '../lib/enums/role.js';
import { defineList, filterBy } from '../lib/list-query.js';

/** `GET /users`. */
export const usersList = defineList({
  sort: {
    name: users.name,
    email: users.email,
    createdAt: users.createdAt,
  },
  defaultSort: 'name',
  tiebreaker: users.id,
  filter: {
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
    role: filterBy(z.enum(role), (held) =>
      exists(
        sql`(select 1 from ${userRoles} where ${and(
          eq(userRoles.userId, users.id),
          eq(userRoles.role, held),
        )})`,
      ),
    ),
  },
});
