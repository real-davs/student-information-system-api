import { boolean, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

/** Documents a student owes the registrar, such as Form 137. */
export const requirements = snakeCase.table('requirements', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  code: text().notNull().unique(),
  name: text().notNull(),
  description: text(),
  // Only active, required items are added to new students and judged for clearance.
  isRequired: boolean().notNull().default(true),
  deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});
