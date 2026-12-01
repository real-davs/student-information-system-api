import z from 'zod';
import { namePartsSchema } from '../../lib/utils.js';
import { applicant } from '../entities/applicant.entity.js';

/** Today in UTC, as YYYY-MM-DD, which compares correctly as a string. */
const today = () => new Date().toISOString().slice(0, 10);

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
  // The limits apply to input only. The response schema stays as is.
  .extend({
    firstName: namePartsSchema.shape.firstName,
    middleName: z.string().trim().max(255).nullable(),
    lastName: namePartsSchema.shape.lastName,
    suffix: z.string().trim().max(10).nullable(),
    birthDate: z.iso.date().refine((date) => date < today(), 'The birth date must be before today'),
    email: z.email().max(255),
    contactNumber: z.string().trim().min(1).max(30),
  });

export type CreateApplicantDto = z.infer<typeof createApplicantSchema>;
