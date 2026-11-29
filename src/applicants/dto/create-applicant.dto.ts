import z from 'zod';
import { applicant } from '../entities/applicant.entity.js';

export const createApplicantSchema = applicant.pick({
  firstName: true,
  middleName: true,
  lastName: true,
  suffix: true,
  gender: true,
  birthDate: true,
  civilStatus: true,
  email: true,
  contactNumber: true,
});

export type CreateApplicantDto = z.infer<typeof createApplicantSchema>;
