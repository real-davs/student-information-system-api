import { and, eq, isNull } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { requirements } from '../database/schemas/catalog/requirement.js';
import { studentRequirements } from '../database/schemas/students/student-requirement.js';
import { notDeleted } from '../lib/lifecycle.js';

/**
 * Adds a pending row for every active, required catalog item the student doesn't
 * have yet, in the caller's transaction.
 */
export const insertPendingRequirements = async (
  tx: Transaction,
  studentId: string,
): Promise<void> => {
  const items = await tx
    .select({ requirementId: requirements.id })
    .from(requirements)
    .where(
      and(
        eq(requirements.isRequired, true),
        isNull(requirements.deactivatedAt),
        notDeleted(requirements),
      ),
    );
  if (items.length === 0) return;

  await tx
    .insert(studentRequirements)
    .values(items.map(({ requirementId }) => ({ studentId, requirementId })))
    .onConflictDoNothing({
      target: [studentRequirements.studentId, studentRequirements.requirementId],
    });
};
