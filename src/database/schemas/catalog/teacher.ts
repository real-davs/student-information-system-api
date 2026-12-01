import { index, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { teacherPosition } from '../../../lib/enums/teacher-position.js';
import { users } from '../users/user.js';
import { departments } from './department.js';

export const teacherPositionEnum = pgEnum('teacher_position', teacherPosition);

// The account holds the email, sign-in and deactivation; its `name` is always
// fullName() of the parts here. Employee numbers stay unique across soft-deleted
// rows: a deleted teacher is restored, not created again.
export const teachers = snakeCase.table(
  'teachers',
  {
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
    departmentId: text()
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    employeeNumber: text().notNull().unique(),
    // Null means regular faculty.
    position: teacherPositionEnum(),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [index('teachers_department_id_index').on(table.departmentId)],
);
