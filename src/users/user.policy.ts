import { Policy } from '@nestjs/authorization';
import type { User } from './users.schema.js';
import { role } from '../lib/enums/role.js';
import { hasRole } from './has-role.js';

@Policy()
export class UserPolicy {
  create(user: User | null) {
    return hasRole(user, role.Admin);
  }

  list(user: User | null) {
    return hasRole(user, role.Admin);
  }

  view(user: User | null, id: string) {
    return this.selfOrAdmin(user, id);
  }

  update(user: User | null, id: string) {
    return this.selfOrAdmin(user, id);
  }

  manageRoles(user: User | null) {
    return hasRole(user, role.Admin);
  }

  /** Deactivate and activate. */
  manageStatus(user: User | null) {
    return hasRole(user, role.Admin);
  }

  private selfOrAdmin(user: User | null, id: string) {
    return user?.id === id || hasRole(user, role.Admin);
  }
}
