import { and, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Section } from '../sections/entities/section.entity.js';
import { enrollments } from '../database/schemas/enrollments/enrollment.js';
import { students } from '../database/schemas/students/student.js';
import { enrollmentStatus } from '../lib/enums/enrollment-status.js';

/** Whether the user is a student currently enrolled in the section. A dropped one isn't. */
export const hasEnrolledStudent = async (
  database: Database | Transaction,
  { id }: Pick<Section, 'id'>,
  userId: string,
): Promise<boolean> => {
  const [row] = await database
    .select({ id: enrollments.id })
    .from(enrollments)
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(
      and(
        eq(enrollments.sectionId, id),
        eq(enrollments.status, enrollmentStatus.Enrolled),
        eq(students.userId, userId),
      ),
    )
    .limit(1);
  return row !== undefined;
};
