import z from 'zod';
import { role } from '../../lib/enums/role.js';
import { namePartsSchema } from '../../lib/utils.js';

/** No password: the welcome email's link sets one. */
export const createUserSchema = namePartsSchema.extend({
  email: z.email(),
  roles: z
    .array(z.enum(role))
    .min(1)
    .transform((roles) => [...new Set(roles)]),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
