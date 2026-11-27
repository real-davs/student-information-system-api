import z from "zod";

export const gender = {
  Male: "male",
  Female: "female",
  "Prefer not to say": "prefer-not-to-say",
} as const;

const GenderEnum = z.enum(gender);

export type GenderEnum = z.infer<typeof GenderEnum>;
