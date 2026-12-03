import { date, index, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { attendanceStatus } from '../../../lib/enums/attendance-status.js';
import { enrollments } from '../enrollments/enrollment.js';
import { users } from '../users/user.js';
import { sections } from './section.js';

export const attendanceStatusEnum = pgEnum('attendance_status', attendanceStatus);

// A student's mark for one class date. Corrected with an update, never deleted.
export const attendanceRecords = snakeCase.table(
  'attendance_records',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    enrollmentId: text()
      .notNull()
      .references(() => enrollments.id, { onDelete: 'restrict' }),
    // Copies the enrollment's section, which never changes, so a day needs no join.
    sectionId: text()
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    attendedOn: date({ mode: 'string' }).notNull(),
    status: attendanceStatusEnum().notNull(),
    remarks: text(),
    recordedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('attendance_records_enrollment_id_attended_on_key').on(
      table.enrollmentId,
      table.attendedOn,
    ),
    index('attendance_records_section_id_attended_on_index').on(table.sectionId, table.attendedOn),
  ],
);
