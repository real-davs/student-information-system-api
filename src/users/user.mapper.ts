import type { users } from '../database/schemas/users/user.js';
import type { RoleEnum } from '../lib/enums/role.js';
import type { User } from './entities/user.entity.js';

export const toUser = (
  { id, name, email, emailVerifiedAt, deactivatedAt }: typeof users.$inferSelect,
  roles: RoleEnum[],
): User => ({
  id,
  name,
  email,
  emailVerifiedAt: emailVerifiedAt?.toISOString() ?? null,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  roles: [...roles].toSorted(),
});
