import z from 'zod';
import { applicant } from '../entities/applicant.entity.js';

const required = z.string().trim().min(1);

export const createApplicantSchema = applicant
  .pick({
    firstName: true,
    middleName: true,
    lastName: true,
    suffix: true,
    gender: true,
    birthDate: true,
    civilStatus: true,
    email: true,
    contactNumber: true,
  })
  // Blank values are refused, and the rest trimmed. The response schema stays as is.
  .extend({ firstName: required, lastName: required, contactNumber: required });

export type CreateApplicantDto = z.infer<typeof createApplicantSchema>;
