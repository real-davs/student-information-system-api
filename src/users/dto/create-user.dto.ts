import z from "zod";
import { user } from "../users.schema.js";

export const createUserSchema = user
  .pick({
    name: true,
    email: true,
  })
  .safeExtend({ password: z.string().min(12).max(128) });

export type CreateUserDto = z.infer<typeof createUserSchema>;
