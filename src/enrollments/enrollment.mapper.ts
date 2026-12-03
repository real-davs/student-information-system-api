import type { enrollments } from '../database/schemas/enrollments/enrollment.js';
import type { Enrollment } from './entities/enrollment.entity.js';

export type EnrollmentRow = typeof enrollments.$inferSelect;

/** The names shown to every reader. */
export type EnrollmentNames = Pick<
  Enrollment,
  'studentNumber' | 'studentName' | 'sectionCode' | 'subjectCode' | 'subjectTitle'
>;

/** The response shape. `staff` adds the registrar's fields; related records only when loaded. */
export const toEnrollment = (
  { id, studentId, sectionId, termId, status, droppedAt, enrolledBy, reason }: EnrollmentRow,
  { studentNumber, studentName, sectionCode, subjectCode, subjectTitle }: EnrollmentNames,
  staff: boolean,
  related: Pick<Enrollment, 'student' | 'section' | 'term'> = {},
): Enrollment => ({
  id,
  studentId,
  sectionId,
  termId,
  status,
  droppedAt: droppedAt?.toISOString() ?? null,
  studentNumber,
  studentName,
  sectionCode,
  subjectCode,
  subjectTitle,
  ...(staff && { enrolledBy, reason }),
  ...related,
});
