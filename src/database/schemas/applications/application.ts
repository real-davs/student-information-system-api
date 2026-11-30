import { boolean, check, integer, snakeCase, text, unique } from 'drizzle-orm/pg-core';
import { applicationStatus } from '../../../lib/enums/application-status.js';
import { createdAt, id, oneOf, timestampColumn, updatedAt, values } from '../../database.js';
import { applicants } from '../applicants/applicant.js';

export const applications = snakeCase.table(
  'applications',
  {
    id: id().primaryKey(),
    applicantId: text()
      .notNull()
      .references(() => applicants.id, { onDelete: 'restrict' }),
    // courseId
    intakeSchoolYear: integer().notNull(),
    status: text({ enum: values(applicationStatus) }).notNull(),
    lastCompletedStep: integer().notNull().default(0),
    submittedAt: timestampColumn(),
    consent: boolean().notNull(),
    // createdBy
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.applicantId, table.intakeSchoolYear),
    check('applications_status_check', oneOf(table.status, values(applicationStatus))),
  ],
);
