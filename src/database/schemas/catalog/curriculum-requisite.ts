import { sql } from 'drizzle-orm';
import { check, index, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { requisiteType } from '../../../lib/enums/requisite-type.js';
import { curriculumSubjects } from './curriculum-subject.js';

export const requisiteTypeEnum = pgEnum('requisite_type', requisiteType);

// `curriculumSubjectId` requires `requisiteId`, both in the same curriculum
// (checked on write). Removing a required subject is refused in code
// (`curriculum-subject-required`); the cascades serve deleting a curriculum.
export const curriculumRequisites = snakeCase.table(
  'curriculum_requisites',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    curriculumSubjectId: text()
      .notNull()
      .references(() => curriculumSubjects.id, { onDelete: 'cascade' }),
    requisiteId: text()
      .notNull()
      .references(() => curriculumSubjects.id, { onDelete: 'cascade' }),
    type: requisiteTypeEnum().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    unique('curriculum_requisites_curriculum_subject_id_requisite_id_key').on(
      table.curriculumSubjectId,
      table.requisiteId,
    ),
    index('curriculum_requisites_requisite_id_index').on(table.requisiteId),
    check(
      'curriculum_requisites_not_self_check',
      sql`${table.curriculumSubjectId} <> ${table.requisiteId}`,
    ),
  ],
);
