import z from "zod";
import { createUserSchema } from "./create-user.dto.js";

export const updateUserSchema = createUserSchema
  .partial()
  .omit({ password: true });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
