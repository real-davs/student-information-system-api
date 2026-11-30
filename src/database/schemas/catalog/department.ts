import { snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { users } from '../users/user.js';

// Codes and names stay unique across soft-deleted rows: a deleted department is
// restored, not created again.
export const departments = snakeCase.table('departments', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  code: text().notNull().unique(),
  name: text().notNull().unique(),
  // A person heads at most one department. Set only by assign-head (T11).
  headUserId: text()
    .unique()
    .references(() => users.id, { onDelete: 'restrict' }),
  officeLocation: text(),
  // The logo's storage key: saved, never returned.
  logoPath: text(),
  deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});
