import { eq } from 'drizzle-orm';
import type { AuditService } from '../audit-log/audit.service.js';
import type { Transaction } from '../database/database.js';
import type { TeacherRow } from './teacher.mapper.js';
import { departments } from '../database/schemas/catalog/department.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { teacherPosition } from '../lib/enums/teacher-position.js';

/**
 * A teacher's position is `department-head` exactly when their department's
 * `headUserId` is their account. Only assign-head makes someone head; this
 * undoes it, for a head who is deleted, moved to another department or given
 * another position. The caller changes the teacher's position.
 */
export const clearHeadship = async (
  tx: Transaction,
  audit: AuditService,
  teacher: Pick<TeacherRow, 'userId' | 'position'>,
): Promise<void> => {
  if (teacher.position !== teacherPosition.DepartmentHead) return;

  // `headUserId` is unique: a person heads at most one department.
  const [cleared] = await tx
    .update(departments)
    .set({ headUserId: null })
    .where(eq(departments.headUserId, teacher.userId))
    .returning({ id: departments.id });
  if (!cleared) return;

  await audit.record(tx, {
    subject: { type: auditSubjectType.Department, id: cleared.id },
    event: auditEvent.Updated,
    description: 'Cleared department head',
    old: { headUserId: teacher.userId },
    attributes: { headUserId: null },
  });
};
