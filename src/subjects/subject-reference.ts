import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { subjects } from '../database/schemas/catalog/subject.js';
import { notDeleted, requireActive } from '../lib/lifecycle.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record that starts using a subject: a missing or deleted subject is a
 * validation error on `subjectId`, a deactivated one `record-deactivated`. It
 * holds a share lock on the subject until the transaction ends.
 */
export const requireUsableSubject = async (tx: Transaction, id: string): Promise<void> => {
  const [subject] = await tx
    .select({ deactivatedAt: subjects.deactivatedAt })
    .from(subjects)
    .where(and(eq(subjects.id, id), notDeleted(subjects)))
    .for('share');

  if (!subject) {
    throw validationException([{ path: ['subjectId'], message: 'No such subject' }]);
  }
  requireActive(subject, 'The subject');
};
