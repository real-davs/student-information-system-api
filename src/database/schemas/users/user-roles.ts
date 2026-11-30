import { check, primaryKey, snakeCase, text } from 'drizzle-orm/pg-core';
import { role } from '../../../lib/enums/role.js';
import { oneOf, values } from '../../database.js';
import { users } from './user.js';

export const userRoles = snakeCase.table(
  'user_roles',
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: values(role) }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    check('user_roles_role_check', oneOf(table.role, values(role))),
  ],
);
