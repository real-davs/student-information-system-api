import z from 'zod';

/** Derived from the grade scale, never sent. */
export const gradeRemarks = {
  Passed: 'passed',
  Failed: 'failed',
  Incomplete: 'incomplete',
} as const;

export const GradeRemarksEnum = z.enum(gradeRemarks);

export type GradeRemarksEnum = z.infer<typeof GradeRemarksEnum>;
