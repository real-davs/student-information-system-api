import { and, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Section } from './entities/section.entity.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { notDeleted } from '../lib/lifecycle.js';

/** Whether the user is the section's assigned teacher. A section with no teacher has none. */
export const isTaughtBy = async (
  database: Database | Transaction,
  { teacherId }: Pick<Section, 'teacherId'>,
  userId: string,
): Promise<boolean> => {
  if (teacherId === null) return false;

  const [teacher] = await database
    .select({ id: teachers.id })
    .from(teachers)
    .where(and(eq(teachers.id, teacherId), eq(teachers.userId, userId), notDeleted(teachers)))
    .limit(1);
  return teacher !== undefined;
};
