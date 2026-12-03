import { sql } from 'drizzle-orm';
import { check, numeric, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { gradeRemarks } from '../../../lib/enums/grade-remarks.js';
import { users } from '../users/user.js';
import { enrollments } from './enrollment.js';

export const gradeRemarksEnum = pgEnum('grade_remarks', gradeRemarks);

// One grade per enrollment, never deleted.
export const grades = snakeCase.table(
  'grades',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    enrollmentId: text()
      .notNull()
      .unique()
      .references(() => enrollments.id, { onDelete: 'restrict' }),
    // A two-decimal string. Null for an incomplete.
    grade: numeric({ precision: 5, scale: 2 }),
    remarks: gradeRemarksEnum().notNull(),
    encodedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check(
      'grades_incomplete_check',
      sql`(${table.remarks} = 'incomplete') = (${table.grade} is null)`,
    ),
  ],
);
