import { sql } from 'drizzle-orm';
import { index, integer, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { users } from '../users/user.js';
import { studentRequirements } from './student-requirement.js';

/** Files staff uploaded for a student's requirement. Append-only: no update, no delete. */
export const requirementUploads = snakeCase.table(
  'requirement_uploads',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentRequirementId: text()
      .notNull()
      .references(() => studentRequirements.id, { onDelete: 'restrict' }),
    originalName: text().notNull(),
    path: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: integer().notNull(),
    uploadedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Not now(), the transaction's start: a write that waited for the row's lock
    // must not look older than the one it waited for.
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  // A requirement's uploads, newest first.
  (table) => [
    index('requirement_uploads_student_requirement_id_created_at_index').on(
      table.studentRequirementId,
      table.createdAt,
    ),
  ],
);
