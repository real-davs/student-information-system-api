import { and, eq, or, type SQL, sql } from 'drizzle-orm';
import type { User } from '../users/entities/user.entity.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { enrollments } from '../database/schemas/enrollments/enrollment.js';
import { sections } from '../database/schemas/sections/section.js';
import { students } from '../database/schemas/students/student.js';
import { enrollmentStatus } from '../lib/enums/enrollment-status.js';
import { notDeleted } from '../lib/lifecycle.js';
import { can } from '../lib/permissions.js';

/**
 * The enrollments the caller may read: `undefined` means all of them. A student's
 * are their own; a teacher's are the enrolled students of the live sections they
 * teach; someone who is both reads both. For a query that joins the student, the
 * section and the section's teacher.
 */
export const enrollmentScope = (caller: User): SQL | undefined => {
  if (can(caller, 'enrollments.view')) return undefined;

  return or(
    can(caller, 'enrollments.viewOwn') ? eq(students.userId, caller.id) : undefined,
    can(caller, 'enrollments.viewTaught')
      ? and(
          eq(enrollments.status, enrollmentStatus.Enrolled),
          eq(teachers.userId, caller.id),
          notDeleted(teachers),
          notDeleted(sections),
        )
      : undefined,
    // Nothing, rather than no condition, for a caller with neither.
    sql`false`,
  );
};
