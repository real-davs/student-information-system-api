import { sql } from 'drizzle-orm';
import { check, index, integer, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { terms } from '../catalog/term.js';
import { students } from '../students/student.js';
import { users } from '../users/user.js';

// An approved unit limit for one student in one term. Corrected with an update,
// never deleted.
export const loadOverrides = snakeCase.table(
  'load_overrides',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentId: text()
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    termId: text()
      .notNull()
      .references(() => terms.id, { onDelete: 'restrict' }),
    unitLimit: integer().notNull(),
    reason: text().notNull(),
    approvedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('load_overrides_student_id_term_id_key').on(table.studentId, table.termId),
    index('load_overrides_term_id_index').on(table.termId),
    check('load_overrides_unit_limit_check', sql`${table.unitLimit} between 1 and 24`),
  ],
);
