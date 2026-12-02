import { and, asc, eq, isNull } from 'drizzle-orm';
import type { AuditService } from '../audit-log/audit.service.js';
import type { Transaction } from '../database/database.js';
import { requirements } from '../database/schemas/catalog/requirement.js';
import { studentRequirements } from '../database/schemas/students/student-requirement.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { notDeleted } from '../lib/lifecycle.js';

export type StudentRequirementRow = typeof studentRequirements.$inferSelect;

/** The catalog items that students owe: required, active and not deleted. */
export const isOwedItem = and(
  eq(requirements.isRequired, true),
  isNull(requirements.deactivatedAt),
  notDeleted(requirements),
);

/**
 * Adds a pending row for every active, required catalog item the student doesn't
 * have yet, in the caller's transaction. Returns only the rows it added.
 */
export const insertPendingRequirements = async (
  tx: Transaction,
  audit: AuditService,
  studentId: string,
): Promise<StudentRequirementRow[]> => {
  const items = await tx
    .select({ requirementId: requirements.id })
    .from(requirements)
    .where(isOwedItem)
    .orderBy(asc(requirements.code));
  if (items.length === 0) return [];

  const rows = await tx
    .insert(studentRequirements)
    .values(items.map(({ requirementId }) => ({ studentId, requirementId })))
    .onConflictDoNothing({
      target: [studentRequirements.studentId, studentRequirements.requirementId],
    })
    .returning();

  for (const row of rows) {
    // One connection, so one at a time, and the entries keep the items' order.
    // oxlint-disable-next-line no-await-in-loop
    await audit.record(tx, {
      subject: { type: auditSubjectType.StudentRequirement, id: row.id },
      event: auditEvent.Created,
      description: 'Added student requirement',
      attributes: row,
      properties: { studentId },
    });
  }
  return rows;
};
