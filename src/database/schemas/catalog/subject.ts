import { sql } from 'drizzle-orm';
import { boolean, check, index, numeric, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { departments } from './department.js';

/** Units have one decimal place, below 100: exact, unlike a float. */
const unitsColumn = () => numeric({ precision: 3, scale: 1, mode: 'number' });

export const subjects = snakeCase.table(
  'subjects',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    // Null means shared (general education, PE, NSTP): in every department's list.
    departmentId: text().references(() => departments.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(),
    title: text().notNull(),
    // `units` is lecture plus laboratory, set on save.
    lectureUnits: unitsColumn().notNull(),
    laboratoryUnits: unitsColumn().notNull(),
    // Up to 99.9 + 99.9.
    units: numeric({ precision: 4, scale: 1, mode: 'number' }).notNull(),
    // False for PE and NSTP, which don't count toward the unit limit.
    countsTowardLoad: boolean().notNull().default(true),
    deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('subjects_department_id_index').on(table.departmentId),
    check(
      'subjects_units_check',
      sql`${table.lectureUnits} between 0 and 99 and ${table.laboratoryUnits} between 0 and 99 and ${table.units} > 0`,
    ),
  ],
);
