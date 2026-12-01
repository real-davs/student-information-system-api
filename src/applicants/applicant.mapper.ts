import type { applicants } from '../database/schemas/applicants/applicant.js';
import type { Applicant } from './entities/applicant.entity.js';

export const toApplicant = ({
  id,
  userId,
  firstName,
  middleName,
  lastName,
  suffix,
  gender,
  birthDate,
  civilStatus,
  email,
  contactNumber,
  createdAt,
  deletedAt,
}: typeof applicants.$inferSelect): Applicant => {
  return {
    id,
    userId,
    firstName,
    middleName,
    lastName,
    suffix,
    gender,
    birthDate,
    civilStatus,
    email,
    contactNumber,
    createdAt: createdAt.toISOString(),
    deletedAt: deletedAt?.toISOString() ?? null,
  };
};
