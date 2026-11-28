import { z } from "zod";

export const user = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.email(),
    emailVerifiedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: "User" });

export type User = z.infer<typeof user>;
