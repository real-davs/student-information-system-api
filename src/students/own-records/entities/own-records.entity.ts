import z from 'zod';
import { curriculumSubject } from '../../../curricula/subjects/entities/curriculum-subject.entity.js';
import { attendanceStatus } from '../../../lib/enums/attendance-status.js';
import { GradeRemarksEnum } from '../../../lib/enums/grade-remarks.js';
import { studentRequirementStatus } from '../../../lib/enums/student-requirement-status.js';
import { sectionSchedule } from '../../../sections/entities/section.entity.js';
import { term } from '../../../terms/entities/term.entity.js';

/** What every class shows. */
const ownClass = {
  enrollmentId: z.uuid(),
  sectionId: z.uuid(),
  sectionCode: z.string(),
  subjectCode: z.string(),
  subjectTitle: z.string(),
  term,
};

export const ownScheduledClass = z
  .object({
    ...ownClass,
    teacherName: z.string().nullable().describe('Null until a teacher is assigned.'),
    schedules: z.array(sectionSchedule).describe('Ordered by day, then start time.'),
  })
  .meta({ id: 'OwnScheduledClass' });

export const ownGrade = z
  .object({
    ...ownClass,
    submittedAt: z.iso.datetime().nullable().describe('Null until the teacher submits the grades.'),
    grade: z.string().nullable().describe('Two decimals. Null for an incomplete, or before that.'),
    remarks: GradeRemarksEnum.nullable().describe('Null before the grades are submitted.'),
  })
  .meta({ id: 'OwnGrade' });

export const ownAttendance = z
  .object({
    ...ownClass,
    present: z.int(),
    absent: z.int(),
    late: z.int(),
    excused: z.int(),
    days: z
      .array(z.object({ date: z.iso.date(), status: z.enum(attendanceStatus) }))
      .describe('Ordered by date.'),
  })
  .meta({ id: 'OwnAttendance' });

export const ownRequirement = z
  .object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    status: z.enum(studentRequirementStatus),
    uploadedAt: z.iso.datetime().nullable().describe('When the latest file was uploaded.'),
    remarks: z.string().nullable().describe("The latest review's."),
    reviewedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'OwnRequirement' });

/** Incomplete and failed only once no better result, or seat, replaces them. */
export const subjectProgress = {
  Passed: 'passed',
  InProgress: 'in-progress',
  Incomplete: 'incomplete',
  Failed: 'failed',
  NotTaken: 'not-taken',
} as const;

const SubjectProgressEnum = z.enum(subjectProgress);

export const ownCurriculum = z
  .object({
    curriculumId: z.uuid(),
    subjects: z
      .array(curriculumSubject.extend({ progress: SubjectProgressEnum }))
      .describe('In curriculum order: year, then term.'),
  })
  .meta({ id: 'OwnCurriculum' });

export type OwnScheduledClass = z.infer<typeof ownScheduledClass>;
export type OwnGrade = z.infer<typeof ownGrade>;
export type OwnAttendance = z.infer<typeof ownAttendance>;
export type OwnRequirement = z.infer<typeof ownRequirement>;
export type OwnCurriculum = z.infer<typeof ownCurriculum>;
export type SubjectProgressEnum = z.infer<typeof SubjectProgressEnum>;
