import z from 'zod';
import { EnrollmentStatusEnum } from '../../lib/enums/enrollment-status.js';
import { section } from '../../sections/entities/section.entity.js';
import { student } from '../../students/entities/student.entity.js';
import { term } from '../../terms/entities/term.entity.js';

export const enrollment = z
  .object({
    id: z.uuid(),
    studentId: z.uuid(),
    sectionId: z.uuid(),
    /** The section's term. */
    termId: z.uuid(),
    status: EnrollmentStatusEnum,
    droppedAt: z.iso.datetime().nullable(),
    // For callers who may not use the includes: a teacher's roster, a student's classes.
    studentNumber: z.string(),
    studentName: z.string(),
    sectionCode: z.string(),
    subjectCode: z.string(),
    subjectTitle: z.string(),
    enrolledBy: z.uuid().optional().describe('For the registrar only.'),
    reason: z.string().optional().describe('The last add or drop. For the registrar only.'),
    student: student.optional().describe('With `include=student`.'),
    section: section.optional().describe('With `include=section`, with its schedules.'),
    term: term.optional().describe('With `include=term`.'),
  })
  .meta({ id: 'Enrollment' });

export type Enrollment = z.infer<typeof enrollment>;
