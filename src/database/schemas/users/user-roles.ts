import { pgEnum, primaryKey, snakeCase, text } from 'drizzle-orm/pg-core';
import { role } from '../../../lib/enums/role.js';
import { users } from './user.js';

// Adding a role is an `ALTER TYPE ... ADD VALUE` migration; removing or renaming
// one means rebuilding the type.
export const userRoleEnum = pgEnum('user_role', role);

export const userRoles = snakeCase.table(
  'user_roles',
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: userRoleEnum().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.role] })],
);
