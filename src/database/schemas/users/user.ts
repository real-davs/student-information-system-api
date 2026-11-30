import { snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

export const users = snakeCase.table('users', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  email: text().notNull().unique(),
  name: text().notNull(),
  // Null until a staff-created account sets one through its welcome link.
  password: text(),
  emailVerifiedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});
