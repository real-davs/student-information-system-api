import z from "zod";

export const civilStatus = {
  Single: "single",
  Married: "married",
  Widowed: "widowed",
  Separated: "separated",
  Annulled: "annulled",
  Divorced: "divorced",
} as const;

const CivilStatusEnum = z.enum(civilStatus);

export type CivilStatusEnum = z.infer<typeof CivilStatusEnum>;
