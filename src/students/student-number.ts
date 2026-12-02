import { eq, sql } from 'drizzle-orm';
import { PgAsyncTransaction } from 'drizzle-orm/pg-core';
import type { Transaction } from '../database/database.js';
import { studentNumberCounters } from '../database/schemas/students/student-number-counter.js';
import { defined } from '../lib/utils.js';

/** Five digits: the most one school year can number. */
const MAX_NUMBER = 99_999;

/** `2026-00001`: the intake school year, then the year's counter. */
export const formatStudentNumber = (schoolYear: number, number: number): string =>
  `${schoolYear}-${String(number).padStart(5, '0')}`;

/**
 * The next student number for an intake school year (2027 for 2027–2028, not
 * the year of admission). One counter for the whole college, restarting at
 * 00001 each school year.
 *
 * Only the admitting decision calls it, inside its transaction: the counter row
 * stays locked until that transaction ends, so concurrent admissions wait for
 * each other, and a rollback gives the number back. The unique constraint on
 * `students.student_number` is the backstop. Outside a transaction it refuses
 * to run, because the increment would commit on its own.
 */
export const nextStudentNumber = async (tx: Transaction, schoolYear: number): Promise<string> => {
  if (!(tx instanceof PgAsyncTransaction)) {
    throw new Error('Student numbers are only assigned inside a transaction.');
  }

  // 1. The year's counter, if it's missing. A concurrent insert of the same year
  //    waits for the other transaction, then does nothing.
  await tx.insert(studentNumberCounters).values({ schoolYear }).onConflictDoNothing();

  // 2. Lock it, and increment it.
  const byYear = eq(studentNumberCounters.schoolYear, schoolYear);
  defined((await tx.select().from(studentNumberCounters).where(byYear).for('update'))[0]);
  const { lastNumber } = defined(
    (
      await tx
        .update(studentNumberCounters)
        .set({ lastNumber: sql`${studentNumberCounters.lastNumber} + 1` })
        .where(byYear)
        .returning({ lastNumber: studentNumberCounters.lastNumber })
    )[0],
  );
  if (lastNumber > MAX_NUMBER) {
    throw new Error(`School year ${schoolYear} has used every student number.`);
  }

  // 3. Format it.
  return formatStudentNumber(schoolYear, lastNumber);
};
