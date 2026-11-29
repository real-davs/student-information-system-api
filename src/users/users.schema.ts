import { z } from 'zod';
import { role } from '../lib/enums/role.js';

export const user = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.email(),
    emailVerifiedAt: z.iso.datetime().nullable(),
    deactivatedAt: z.iso.datetime().nullable(),
    roles: z.array(z.enum(role)),
  })
  .meta({ id: 'User' });

export type User = z.infer<typeof user>;
