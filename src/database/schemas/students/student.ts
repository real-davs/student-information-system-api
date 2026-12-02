import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { studentStatus } from '../../../lib/enums/student-status.js';
import { applicants } from '../applicants/applicant.js';
import { courses } from '../catalog/course.js';
import { yearLevelEnum } from '../catalog/curriculum-subject.js';
import { users } from '../users/user.js';

export const studentStatusEnum = pgEnum('student_status', studentStatus);

// Never deleted. The account holds the name and email. Only the admitting
// decision creates a student, with its student number (`YYYY-NNNNN`), which
// never changes.
export const students = snakeCase.table(
  'students',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text()
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    applicantId: text()
      .notNull()
      .unique()
      .references(() => applicants.id, { onDelete: 'restrict' }),
    studentNumber: text().notNull().unique(),
    courseId: text()
      .notNull()
      .references(() => courses.id, { onDelete: 'restrict' }),
    admissionSchoolYear: integer().notNull(),
    yearLevel: yearLevelEnum().notNull().default('first'),
    status: studentStatusEnum().notNull().default('active'),
    // Enrollment consent, for the privacy notice version it names.
    consentGivenAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    consentVersion: text(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('students_course_id_index').on(table.courseId),
    check(
      'students_admission_school_year_check',
      sql`${table.admissionSchoolYear} between 2000 and 2100`,
    ),
  ],
);
