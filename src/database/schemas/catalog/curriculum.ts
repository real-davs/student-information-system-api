import { sql } from 'drizzle-orm';
import { check, integer, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { curriculumStatus } from '../../../lib/enums/curriculum-status.js';
import { users } from '../users/user.js';
import { courses } from './course.js';

export const curriculumStatusEnum = pgEnum('curriculum_status', curriculumStatus);

// One version per course and intake year. Only a draft changes; a published
// curriculum is kept for the students assigned to it.
export const curricula = snakeCase.table(
  'curricula',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    courseId: text()
      .notNull()
      .references(() => courses.id, { onDelete: 'restrict' }),
    intakeSchoolYear: integer().notNull(),
    status: curriculumStatusEnum().notNull().default('draft'),
    // Set by propose, cleared by return-to-draft.
    proposedBy: text().references(() => users.id, { onDelete: 'set null' }),
    publishedBy: text().references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('curricula_course_id_intake_school_year_key').on(table.courseId, table.intakeSchoolYear),
    check(
      'curricula_intake_school_year_check',
      sql`${table.intakeSchoolYear} between 2000 and 2100`,
    ),
  ],
);
