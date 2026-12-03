import { gradeRemarks, type GradeRemarksEnum } from '../../lib/enums/grade-remarks.js';

/** `config/grades.ts`: two-decimal strings. */
export type GradeScale = { allowed: readonly string[]; passing: readonly string[] };

/** The way the scale and the database write it: `1.5` as `1.50`. */
export const normalizeGrade = (grade: string | number): string => Number(grade).toFixed(2);

/** An incomplete has no grade. */
export const remarksFor = ({ passing }: GradeScale, grade: string | null): GradeRemarksEnum => {
  if (grade === null) return gradeRemarks.Incomplete;
  return passing.includes(grade) ? gradeRemarks.Passed : gradeRemarks.Failed;
};
