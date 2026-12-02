import type { students } from '../database/schemas/students/student.js';
import type { users } from '../database/schemas/users/user.js';
import type { Student } from './entities/student.entity.js';

export type StudentRow = typeof students.$inferSelect;

/** The account columns a student's response shows. */
export type StudentAccount = Pick<typeof users.$inferSelect, 'name' | 'email'>;

export const toStudent = (
  {
    id,
    userId,
    applicantId,
    studentNumber,
    courseId,
    admissionSchoolYear,
    yearLevel,
    status,
    consentGivenAt,
    consentVersion,
  }: StudentRow,
  { name, email }: StudentAccount,
  currentCurriculumId: string | null,
  privacyNoticeVersion: string,
): Student => ({
  id,
  userId,
  applicantId,
  studentNumber,
  name,
  email,
  courseId,
  admissionSchoolYear,
  yearLevel,
  status,
  consentGivenAt: consentGivenAt?.toISOString() ?? null,
  consentVersion,
  hasCurrentConsent: consentVersion === privacyNoticeVersion,
  currentCurriculumId,
});
