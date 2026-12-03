import type { grades } from '../../database/schemas/enrollments/grade.js';
import type { SectionRow } from '../section.mapper.js';
import type { SectionGrade, SectionGrades } from './entities/section-grades.entity.js';

export type GradeRow = typeof grades.$inferSelect;

/** An enrolled student, with their grade once there is one. */
export type RosterRow = Pick<SectionGrade, 'enrollmentId' | 'student'> & { grade: GradeRow | null };

export const toSectionGrades = (
  { id, gradesSubmittedAt }: SectionRow,
  roster: RosterRow[],
): SectionGrades => ({
  sectionId: id,
  submittedAt: gradesSubmittedAt?.toISOString() ?? null,
  rows: roster.map(({ enrollmentId, student, grade }) => ({
    enrollmentId,
    student,
    grade: grade?.grade ?? null,
    remarks: grade?.remarks ?? null,
    encodedBy: grade?.encodedBy ?? null,
    updatedAt: grade?.updatedAt.toISOString() ?? null,
  })),
});
