import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Requirements have no owner, so every check is the caller's permission alone. */
@Policy()
export class RequirementPolicy {
  view(user: User | null) {
    return can(user, 'requirements.view');
  }

  create(user: User | null) {
    return can(user, 'requirements.create');
  }

  update(user: User | null) {
    return can(user, 'requirements.update');
  }

  delete(user: User | null) {
    return can(user, 'requirements.delete');
  }

  restore(user: User | null) {
    return can(user, 'requirements.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'requirements.forceDelete');
  }

  activate(user: User | null) {
    return can(user, 'requirements.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'requirements.deactivate');
  }
}
