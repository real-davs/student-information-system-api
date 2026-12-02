import { index, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { users } from '../users/user.js';
import { applications } from './application.js';

/** The registrar's internal notes on an application. Append-only: no update, no delete. */
export const evaluationNotes = snakeCase.table(
  'evaluation_notes',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    applicationId: text()
      .notNull()
      .references(() => applications.id, { onDelete: 'restrict' }),
    authorId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  },
  // An application's notes, newest first.
  (table) => [
    index('evaluation_notes_application_id_created_at_index').on(
      table.applicationId,
      table.createdAt,
    ),
  ],
);
