import { index, snakeCase, text } from 'drizzle-orm/pg-core';
import { createdAt, deactivatedAt, deletedAt, id, updatedAt } from '../../database.js';
import { departments } from './department.js';

// Codes stay unique across soft-deleted rows, as with departments.
export const courses = snakeCase.table(
  'courses',
  {
    id: id().primaryKey(),
    departmentId: text()
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(),
    // The full name, never the abbreviation.
    name: text().notNull(),
    deactivatedAt: deactivatedAt(),
    deletedAt: deletedAt(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index('courses_department_id_index').on(table.departmentId)],
);
