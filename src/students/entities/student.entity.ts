import z from 'zod';
import { course } from '../../courses/entities/course.entity.js';
import { StudentStatusEnum } from '../../lib/enums/student-status.js';
import { YearLevelEnum } from '../../lib/enums/year-level.js';

export const student = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    /** The applicant record the student was admitted from. */
    applicantId: z.uuid(),
    studentNumber: z.string().describe('`YYYY-NNNNN`, from the intake school year. Never changes.'),
    /** The account's name, the name of record. */
    name: z.string(),
    /** The account's email, which the student signs in with. */
    email: z.email(),
    courseId: z.uuid(),
    admissionSchoolYear: z.int().describe('The intake school year: 2027 for 2027–2028.'),
    yearLevel: YearLevelEnum,
    status: StudentStatusEnum,
    consentGivenAt: z.iso.datetime().nullable(),
    /** The privacy notice version the student last consented to. */
    consentVersion: z.string().nullable(),
    /** Whether `consentVersion` is the current privacy notice version. */
    hasCurrentConsent: z.boolean(),
    currentCurriculumId: z.uuid().nullable(),
    course: course.optional().describe('With `include=course`.'),
  })
  .meta({ id: 'Student' });

export type Student = z.infer<typeof student>;
