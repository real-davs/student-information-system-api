import z from 'zod';
import { namePartsSchema } from '../../lib/utils.js';
import { applicant } from '../entities/applicant.entity.js';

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
    // That it's in the past depends on the school's time zone: the service checks it.
    birthDate: z.iso.date(),
    email: z.email().max(255),
    contactNumber: z.string().trim().min(1).max(30),
  });

export type CreateApplicantDto = z.infer<typeof createApplicantSchema>;
