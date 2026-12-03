import { and, asc, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { EnrollmentStatus } from './enrollment-status/entities/enrollment-status.entity.js';
import type { StudentRow } from './student.mapper.js';
import { requirements } from '../database/schemas/catalog/requirement.js';
import { studentRequirements } from '../database/schemas/students/student-requirement.js';
import { studentRequirementStatus } from '../lib/enums/student-requirement-status.js';
import { isOwedItem } from './student-requirements.js';

/**
 * Whether the student is cleared to enroll, and what is missing: the enrollment
 * status, and later enrollment's `not-cleared` rule. Judged against the catalog,
 * so an item the student has no row for is missing too.
 */
export const determineEnrollmentClearance = async (
  database: Database | Transaction,
  student: Pick<StudentRow, 'id' | 'consentVersion'>,
  privacyNoticeVersion: string,
): Promise<EnrollmentStatus> => {
  const items = await database
    .select({
      code: requirements.code,
      name: requirements.name,
      status: studentRequirements.status,
    })
    .from(requirements)
    .leftJoin(
      studentRequirements,
      and(
        eq(studentRequirements.requirementId, requirements.id),
        eq(studentRequirements.studentId, student.id),
      ),
    )
    .where(isOwedItem)
    .orderBy(asc(requirements.code));

  const missingItems: EnrollmentStatus['requirements'] = [];
  for (const { code, name, status } of items) {
    if (
      status !== studentRequirementStatus.Approved &&
      status !== studentRequirementStatus.Waived
    ) {
      missingItems.push({ code, name, status: status ?? 'not-assigned' });
    }
  }

  const missing = missingItems.map(({ code }) => `requirement:${code}`);
  if (student.consentVersion !== privacyNoticeVersion) missing.push('consent');

  return {
    cleared: missing.length === 0,
    missing,
    requirements: missingItems,
    consent: { requiredVersion: privacyNoticeVersion, givenVersion: student.consentVersion },
  };
};
