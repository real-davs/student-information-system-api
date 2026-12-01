import z from 'zod';
import { createApplicantSchema } from './create-applicant.dto.js';

export const updateApplicantSchema = createApplicantSchema.partial();

export type UpdateApplicantDto = z.infer<typeof updateApplicantSchema>;
