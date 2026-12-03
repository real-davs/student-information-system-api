import { sql } from 'drizzle-orm';
import { check, index, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { enrollmentStatus } from '../../../lib/enums/enrollment-status.js';
import { terms } from '../catalog/term.js';
import { sections } from '../sections/section.js';
import { students } from '../students/student.js';
import { users } from '../users/user.js';

export const enrollmentStatusEnum = pgEnum('enrollment_status', enrollmentStatus);

// A student's seat in a section, one row per pair. Never deleted: a drop sets the
// status, and enrolling again brings the row back.
export const enrollments = snakeCase.table(
  'enrollments',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentId: text()
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    sectionId: text()
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    // Copies the section's term, which never changes, so per-term checks need no join.
    termId: text()
      .notNull()
      .references(() => terms.id, { onDelete: 'restrict' }),
    status: enrollmentStatusEnum().notNull().default('enrolled'),
    enrolledBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    droppedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    // Why it was last added or dropped.
    reason: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('enrollments_student_id_section_id_key').on(table.studentId, table.sectionId),
    index('enrollments_student_id_term_id_index').on(table.studentId, table.termId),
    index('enrollments_section_id_status_index').on(table.sectionId, table.status),
    index('enrollments_term_id_index').on(table.termId),
    check(
      'enrollments_dropped_at_check',
      sql`(${table.status} = 'dropped') = (${table.droppedAt} is not null)`,
    ),
  ],
);
