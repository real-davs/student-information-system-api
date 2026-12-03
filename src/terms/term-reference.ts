import { eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { terms } from '../database/schemas/catalog/term.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record created in a term: a missing term is a validation error on
 * `termId`. It holds a share lock on the term until the transaction ends.
 */
export const requireTerm = async (tx: Transaction, id: string): Promise<void> => {
  const [term] = await tx.select({ id: terms.id }).from(terms).where(eq(terms.id, id)).for('share');

  if (!term) {
    throw validationException([{ path: ['termId'], message: 'No such term' }]);
  }
};
