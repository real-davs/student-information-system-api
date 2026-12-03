import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { users } from '../database/schemas/users/user.js';
import { notDeleted, requireActive } from '../lib/lifecycle.js';
import { defined } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record that starts using a teacher: a missing or deleted teacher is a
 * validation error on `teacherId`, one whose account is deactivated
 * `record-deactivated`. It holds share locks on the teacher, then the account
 * (the order deleting a teacher takes them), until the transaction ends.
 */
export const requireUsableTeacher = async (tx: Transaction, id: string): Promise<void> => {
  const [teacher] = await tx
    .select({ userId: teachers.userId })
    .from(teachers)
    .where(and(eq(teachers.id, id), notDeleted(teachers)))
    .for('share');

  if (!teacher) {
    throw validationException([{ path: ['teacherId'], message: 'No such teacher' }]);
  }

  const [account] = await tx
    .select({ deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(eq(users.id, teacher.userId))
    .for('share');
  requireActive(defined(account), 'The teacher');
};
