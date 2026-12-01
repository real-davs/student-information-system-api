import { index, pgEnum, snakeCase, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { subjectCategory } from '../../../lib/enums/subject-category.js';
import { yearLevel } from '../../../lib/enums/year-level.js';
import { curricula } from './curriculum.js';
import { subjects } from './subject.js';
import { termKindEnum } from './term.js';

export const yearLevelEnum = pgEnum('year_level', yearLevel);
export const subjectCategoryEnum = pgEnum('subject_category', subjectCategory);

// A subject's place in one curriculum: its year and term.
export const curriculumSubjects = snakeCase.table(
  'curriculum_subjects',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    curriculumId: text()
      .notNull()
      .references(() => curricula.id, { onDelete: 'cascade' }),
    subjectId: text()
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    yearLevel: yearLevelEnum().notNull(),
    term: termKindEnum().notNull(),
    category: subjectCategoryEnum().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('curriculum_subjects_curriculum_id_subject_id_key').on(
      table.curriculumId,
      table.subjectId,
    ),
    index('curriculum_subjects_subject_id_index').on(table.subjectId),
  ],
);
