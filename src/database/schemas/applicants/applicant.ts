import { check, date, snakeCase, text } from 'drizzle-orm/pg-core';
import { civilStatus } from '../../../lib/enums/civil-status.js';
import { gender } from '../../../lib/enums/gender.js';
import { createdAt, id, oneOf, updatedAt, values } from '../../database.js';
import { users } from '../users/user.js';

export const applicants = snakeCase.table(
  'applicants',
  {
    id: id().primaryKey(),
    userId: text()
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    firstName: text().notNull(),
    middleName: text(),
    lastName: text().notNull(),
    suffix: text(),
    gender: text({ enum: values(gender) }).notNull(),
    // YYYY-MM-DD: a calendar date, with no time zone.
    birthDate: date({ mode: 'string' }).notNull(),
    civilStatus: text({ enum: values(civilStatus) }).notNull(),
    email: text().notNull().unique(),
    contactNumber: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('applicants_gender_check', oneOf(table.gender, values(gender))),
    check('applicants_civil_status_check', oneOf(table.civilStatus, values(civilStatus))),
  ],
);
