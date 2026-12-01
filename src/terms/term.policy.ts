import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Terms have no owner, so every check is the caller's permission alone. */
@Policy()
export class TermPolicy {
  view(user: User | null) {
    return can(user, 'terms.view');
  }

  create(user: User | null) {
    return can(user, 'terms.create');
  }

  update(user: User | null) {
    return can(user, 'terms.update');
  }

  delete(user: User | null) {
    return can(user, 'terms.delete');
  }

  setCurrent(user: User | null) {
    return can(user, 'terms.current');
  }
}
