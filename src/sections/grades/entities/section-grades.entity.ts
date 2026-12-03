import z from 'zod';
import { GradeRemarksEnum } from '../../../lib/enums/grade-remarks.js';

const sectionGrade = z
  .object({
    enrollmentId: z.uuid(),
    student: z.object({ id: z.uuid(), studentNumber: z.string(), name: z.string() }),
    grade: z.string().nullable().describe('Two decimals. Null for an incomplete, or no grade yet.'),
    remarks: GradeRemarksEnum.nullable().describe('From the scale. Null for no grade yet.'),
    encodedBy: z.uuid().nullable(),
    updatedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'SectionGrade' });

export const sectionGrades = z
  .object({
    sectionId: z.uuid(),
    submittedAt: z.iso.datetime().nullable().describe('When the grades were locked.'),
    rows: z.array(sectionGrade).describe('Every enrolled student, by name.'),
  })
  .meta({ id: 'SectionGrades' });

export type SectionGrade = z.infer<typeof sectionGrade>;
export type SectionGrades = z.infer<typeof sectionGrades>;
