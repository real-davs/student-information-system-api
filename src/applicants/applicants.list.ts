import { eq } from "drizzle-orm";
import z from "zod";
import { applicants } from "../database/schema.js";
import { defineList, filterBy } from "../lib/list-query.js";
import { isAdmin } from "../lib/record-access.js";
import { normalizeEmail } from "../lib/utils.js";
import { user } from "../users/users.schema.js";
import { applicant } from "./entities/applicant.entity.js";

/** `GET /applicants`. Whose profiles is decided by `listScope`. */
export const applicantsList = defineList<"user">({
  sort: {
    lastName: applicants.lastName,
    createdAt: applicants.createdAt,
  },
  defaultSort: "-createdAt",
  tiebreaker: applicants.id,
  filter: {
    email: filterBy(z.string(), (email) =>
      eq(applicants.email, normalizeEmail(email)),
    ),
  },
  // Only those who may list accounts (`UserPolicy.list`) see them here.
  include: { user: isAdmin },
});

export const applicantListItem = applicant
  .extend({ user: user.optional() })
  .meta({ id: "ApplicantListItem" });

export type ApplicantListItem = z.infer<typeof applicantListItem>;
