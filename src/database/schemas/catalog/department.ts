import { snakeCase, text } from 'drizzle-orm/pg-core';
import { createdAt, deactivatedAt, deletedAt, id, updatedAt } from '../../database.js';
import { users } from '../users/user.js';

// Codes and names stay unique across soft-deleted rows: a deleted department is
// restored, not created again.
export const departments = snakeCase.table('departments', {
  id: id().primaryKey(),
  code: text().notNull().unique(),
  name: text().notNull().unique(),
  // A person heads at most one department. Set only by assign-head (T11).
  headUserId: text()
    .unique()
    .references(() => users.id, { onDelete: 'restrict' }),
  officeLocation: text(),
  // The logo's storage key: saved, never returned.
  logoPath: text(),
  deactivatedAt: deactivatedAt(),
  deletedAt: deletedAt(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
