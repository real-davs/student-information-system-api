import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { departments } from '../database/schemas/catalog/department.js';
import { notDeleted, requireActive } from '../lib/lifecycle.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record created in, or moved into, a department: a missing or deleted
 * department is a 422 on `departmentId`, a deactivated one `record-deactivated`.
 * It holds a share lock on the department until the transaction ends, so the
 * department can't be deactivated or deleted before the record commits.
 */
export const requireUsableDepartment = async (tx: Transaction, id: string): Promise<void> => {
  const [department] = await tx
    .select({ deactivatedAt: departments.deactivatedAt })
    .from(departments)
    .where(and(eq(departments.id, id), notDeleted(departments)))
    .for('share');

  if (!department) {
    throw validationException([{ path: ['departmentId'], message: 'No such department' }]);
  }
  requireActive(department, 'The department');
};
