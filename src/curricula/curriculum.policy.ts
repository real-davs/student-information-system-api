import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/**
 * Curricula have no owner, so every check is the caller's permission alone.
 * `propose` and `publish` are separate so department heads can take `propose`.
 */
@Policy()
export class CurriculumPolicy {
  view(user: User | null) {
    return can(user, 'curricula.view');
  }

  create(user: User | null) {
    return can(user, 'curricula.create');
  }

  update(user: User | null) {
    return can(user, 'curricula.update');
  }

  delete(user: User | null) {
    return can(user, 'curricula.delete');
  }

  propose(user: User | null) {
    return can(user, 'curricula.propose');
  }

  returnToDraft(user: User | null) {
    return can(user, 'curricula.returnToDraft');
  }

  publish(user: User | null) {
    return can(user, 'curricula.publish');
  }
}
