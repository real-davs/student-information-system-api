import { index, integer, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { applicationStatus } from '../../../lib/enums/application-status.js';
import { applicants } from '../applicants/applicant.js';
import { courses } from '../catalog/course.js';
import { users } from '../users/user.js';

export const applicationStatusEnum = pgEnum('application_status', applicationStatus);

export const applications = snakeCase.table(
  'applications',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    applicantId: text()
      .notNull()
      .references(() => applicants.id, { onDelete: 'restrict' }),
    courseId: text()
      .notNull()
      .references(() => courses.id, { onDelete: 'restrict' }),
    intakeSchoolYear: integer().notNull(),
    status: applicationStatusEnum().notNull(),
    lastCompletedStep: integer().notNull().default(0),
    submittedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    // Stamped on submit, which records the applicant's consent.
    consentGivenAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  // Unique across soft-deleted rows: a deleted application is restored instead.
  (table) => [
    unique().on(table.applicantId, table.courseId, table.intakeSchoolYear),
    index('applications_course_id_index').on(table.courseId),
  ],
);
