import { date, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { civilStatus } from '../../../lib/enums/civil-status.js';
import { gender } from '../../../lib/enums/gender.js';
import { users } from '../users/user.js';

export const genderEnum = pgEnum('gender', gender);
export const civilStatusEnum = pgEnum('civil_status', civilStatus);

// Emails and owners stay unique across soft-deleted rows: a deleted profile is
// restored, not created again.
export const applicants = snakeCase.table('applicants', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'restrict' }),
  firstName: text().notNull(),
  middleName: text(),
  lastName: text().notNull(),
  suffix: text(),
  gender: genderEnum().notNull(),
  // YYYY-MM-DD: a calendar date, with no time zone.
  birthDate: date({ mode: 'string' }).notNull(),
  civilStatus: civilStatusEnum().notNull(),
  email: text().notNull().unique(),
  contactNumber: text().notNull(),
  deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});
