import z from "zod";
import { application } from "../entities/application.entity.js";

export const createApplicationSchema = application.pick({
  intakeSchoolYear: true,
  status: true,
  lastCompletedStep: true,
  consent: true,
});

export type CreateApplicationDto = z.infer<typeof createApplicationSchema>;
