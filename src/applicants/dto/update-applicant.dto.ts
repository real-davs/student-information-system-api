import { applicant } from "../entities/applicant.entity.js";
import z from "zod";

export const updateApplicantSchema = applicant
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
  .partial();

export type UpdateApplicantDto = z.infer<typeof updateApplicantSchema>;
