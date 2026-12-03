import type { grades } from '../../database/schemas/enrollments/grade.js';
import type { StudentRequirement } from '../student-requirements/entities/student-requirement.entity.js';
import type { OwnRequirement, SubjectProgressEnum } from './entities/own-records.entity.js';
import { gradeRemarks, type GradeRemarksEnum } from '../../lib/enums/grade-remarks.js';
import { subjectProgress } from './entities/own-records.entity.js';

/** Hidden until the teacher submits, and again after an unlock. */
export const visibleGrade = (
  submittedAt: Date | null,
  grade: Pick<typeof grades.$inferSelect, 'grade' | 'remarks'> | null,
): { grade: string | null; remarks: GradeRemarksEnum | null } =>
  submittedAt !== null && grade
    ? { grade: grade.grade, remarks: grade.remarks }
    : { grade: null, remarks: null };

/** From a subject's enrolled seats: each one's visible remarks, `null` while in progress. */
export const progressOf = (seats: (GradeRemarksEnum | null)[]): SubjectProgressEnum => {
  if (seats.includes(gradeRemarks.Passed)) return subjectProgress.Passed;
  if (seats.includes(null)) return subjectProgress.InProgress;
  if (seats.includes(gradeRemarks.Incomplete)) return subjectProgress.Incomplete;
  return seats.length > 0 ? subjectProgress.Failed : subjectProgress.NotTaken;
};

/** Without the staff's ids, or the file. */
export const toOwnRequirement = ({
  id,
  status,
  requirement: { code, name, description },
  latestUpload,
  latestReview,
}: StudentRequirement): OwnRequirement => ({
  id,
  code,
  name,
  description,
  status,
  uploadedAt: latestUpload?.createdAt ?? null,
  remarks: latestReview?.remarks ?? null,
  reviewedAt: latestReview?.createdAt ?? null,
});
