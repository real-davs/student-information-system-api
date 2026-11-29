import z from "zod";
import { applicationStatus } from "../../lib/enums/application-status.js";

export const application = z
  .object({
    id: z.uuid(),
    applicantId: z.uuid(),
    intakeSchoolYear: z.int(),
    status: z.enum(applicationStatus),
    lastCompletedStep: z.int(),
    submittedAt: z.iso.datetime().nullable(),
    consent: z.boolean(),
  })
  .meta({ id: "Application" });

export type Application = z.infer<typeof application>;
