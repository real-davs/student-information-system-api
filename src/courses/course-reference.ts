import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { courses } from '../database/schemas/catalog/course.js';
import { notDeleted, requireActive } from '../lib/lifecycle.js';
import { validationException } from '../lib/validation-errors.js';

/**
 * For a record created for, or moved to, a course: a missing or deleted course
 * is a validation error on `courseId`, a deactivated one `record-deactivated`.
 * It holds a share lock on the course until the transaction ends.
 */
export const requireUsableCourse = async (tx: Transaction, id: string): Promise<void> => {
  const [course] = await tx
    .select({ deactivatedAt: courses.deactivatedAt })
    .from(courses)
    .where(and(eq(courses.id, id), notDeleted(courses)))
    .for('share');

  if (!course) {
    throw validationException([{ path: ['courseId'], message: 'No such course' }]);
  }
  requireActive(course, 'The course');
};
