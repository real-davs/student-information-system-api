import z from 'zod';
import { namePartsSchema } from '../../lib/utils.js';

export const createUserSchema = namePartsSchema.extend({
  email: z.email(),
  password: z.string().min(12).max(128),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
