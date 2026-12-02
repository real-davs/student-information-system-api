import { sql } from 'drizzle-orm';
import { check, integer, snakeCase } from 'drizzle-orm/pg-core';

// One counter for the whole college per intake school year. Only
// nextStudentNumber() writes it, inside the admission's transaction.
export const studentNumberCounters = snakeCase.table(
  'student_number_counters',
  {
    schoolYear: integer().primaryKey(),
    lastNumber: integer().notNull().default(0),
  },
  (table) => [
    check(
      'student_number_counters_school_year_check',
      sql`${table.schoolYear} between 2000 and 2100`,
    ),
    check('student_number_counters_last_number_check', sql`${table.lastNumber} >= 0`),
  ],
);
