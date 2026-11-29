import z from "zod";
import { applicationStatus } from "../../lib/enums/application-status.js";

/** What a review can set. Applicants submit through their own route. */
export const changeApplicationStatusSchema = z.object({
  status: z.enum([
    applicationStatus.UnderReview,
    applicationStatus.Admitted,
    applicationStatus.Waitlisted,
    applicationStatus.Rejected,
  ]),
});

export type ChangeApplicationStatusDto = z.infer<
  typeof changeApplicationStatusSchema
>;
