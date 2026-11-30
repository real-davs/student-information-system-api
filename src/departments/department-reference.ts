import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { departments } from '../database/schema.js';
import { notDeleted, requireActive } from '../lib/lifecycle.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record created in, or moved into, a department: a missing or deleted
 * department is a 422 on `departmentId`, a deactivated one `record-deactivated`.
 */
export const requireUsableDepartment = (tx: Transaction, id: string): void => {
  const department = tx
    .select({ deactivatedAt: departments.deactivatedAt })
    .from(departments)
    .where(and(eq(departments.id, id), notDeleted(departments)))
    .get();

  if (!department) {
    throw validationException([{ path: ['departmentId'], message: 'No such department' }]);
  }
  requireActive(department, 'The department');
};
