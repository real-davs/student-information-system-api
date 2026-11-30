import { snakeCase, text } from 'drizzle-orm/pg-core';
import { createdAt, id, timestampColumn, updatedAt } from '../../database.js';

export const users = snakeCase.table('users', {
  id: id().primaryKey(),
  email: text().notNull().unique(),
  name: text().notNull(),
  // Null until a staff-created account sets one through its welcome link.
  password: text(),
  emailVerifiedAt: timestampColumn(),
  deactivatedAt: timestampColumn(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
