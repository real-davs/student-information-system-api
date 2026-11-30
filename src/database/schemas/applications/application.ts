import { boolean, integer, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { applicationStatus } from '../../../lib/enums/application-status.js';
import { applicants } from '../applicants/applicant.js';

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
    // courseId
    intakeSchoolYear: integer().notNull(),
    status: applicationStatusEnum().notNull(),
    lastCompletedStep: integer().notNull().default(0),
    submittedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    consent: boolean().notNull(),
    // createdBy
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [unique().on(table.applicantId, table.intakeSchoolYear)],
);
