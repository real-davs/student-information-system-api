import { z } from 'zod';
import { role } from '../../lib/enums/role.js';
import { permissions } from '../../lib/permissions.js';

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

/** The signed-in user, with what their roles allow, for a client to show or hide. */
export const currentUser = user
  .extend({ permissions: z.array(z.enum(permissions)) })
  .meta({ id: 'CurrentUser' });

export type CurrentUserResponse = z.infer<typeof currentUser>;
