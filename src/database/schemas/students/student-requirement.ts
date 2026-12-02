import { index, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { studentRequirementStatus } from '../../../lib/enums/student-requirement-status.js';
import { requirements } from '../catalog/requirement.js';
import { students } from './student.js';

export const studentRequirementStatusEnum = pgEnum(
  'student_requirement_status',
  studentRequirementStatus,
);

// One row per student and requirement: requirements are one-time.
export const studentRequirements = snakeCase.table(
  'student_requirements',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentId: text()
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    requirementId: text()
      .notNull()
      .references(() => requirements.id, { onDelete: 'restrict' }),
    status: studentRequirementStatusEnum().notNull().default('pending'),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('student_requirements_student_id_requirement_id_key').on(
      table.studentId,
      table.requirementId,
    ),
    index('student_requirements_requirement_id_index').on(table.requirementId),
  ],
);
