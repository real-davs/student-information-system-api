import { sql } from 'drizzle-orm';
import { boolean, index, snakeCase, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { curricula } from '../catalog/curriculum.js';
import { users } from '../users/user.js';
import { students } from './student.js';

// A student's curriculum history. Exactly one row per student is current: the
// partial unique index allows at most one, and every change runs under a lock on
// the student's row. The first row, at admission, has no reason; later ones do.
export const studentCurricula = snakeCase.table(
  'student_curricula',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentId: text()
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    curriculumId: text()
      .notNull()
      .references(() => curricula.id, { onDelete: 'restrict' }),
    isCurrent: boolean().notNull(),
    assignedBy: text().references(() => users.id, { onDelete: 'set null' }),
    reason: text(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('student_curricula_current_key')
      .on(table.studentId)
      .where(sql`${table.isCurrent}`),
    index('student_curricula_student_id_index').on(table.studentId),
    index('student_curricula_curriculum_id_index').on(table.curriculumId),
  ],
);
