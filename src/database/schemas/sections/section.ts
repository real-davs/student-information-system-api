import { sql } from 'drizzle-orm';
import { check, index, smallint, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { subjects } from '../catalog/subject.js';
import { teachers } from '../catalog/teacher.js';
import { terms } from '../catalog/term.js';

// One class of a subject in a term. The code stays unique across soft-deleted
// rows: a deleted section is restored, not created again.
export const sections = snakeCase.table(
  'sections',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    // The term and subject never change.
    termId: text()
      .notNull()
      .references(() => terms.id, { onDelete: 'restrict' }),
    subjectId: text()
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    // Null until a teacher is assigned.
    teacherId: text().references(() => teachers.id, { onDelete: 'restrict' }),
    code: text().notNull(),
    capacity: smallint().notNull(),
    // The grade lock: set when the grades are submitted.
    gradesSubmittedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('sections_term_id_subject_id_code_key').on(table.termId, table.subjectId, table.code),
    index('sections_subject_id_index').on(table.subjectId),
    index('sections_teacher_id_index').on(table.teacherId),
    check('sections_capacity_check', sql`${table.capacity} > 0`),
  ],
);
