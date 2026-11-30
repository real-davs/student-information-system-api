import { index, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { departments } from './department.js';

// Codes stay unique across soft-deleted rows, as with departments.
export const courses = snakeCase.table(
  'courses',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    departmentId: text()
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(),
    // The full name, never the abbreviation.
    name: text().notNull(),
    deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [index('courses_department_id_index').on(table.departmentId)],
);
