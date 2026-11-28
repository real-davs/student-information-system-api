import z from "zod";
import { application } from "../entities/application.entity.js";

export const updateApplicationSchema = application
  .pick({
    intakeSchoolYear: true,
    status: true,
    lastCompletedStep: true,
    consent: true,
  })
  .partial();

export type UpdateApplicationDto = z.infer<typeof updateApplicationSchema>;
