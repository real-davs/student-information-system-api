import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Subjects have no owner, so every check is the caller's permission alone. */
@Policy()
export class SubjectPolicy {
  view(user: User | null) {
    return can(user, 'subjects.view');
  }

  create(user: User | null) {
    return can(user, 'subjects.create');
  }

  update(user: User | null) {
    return can(user, 'subjects.update');
  }

  delete(user: User | null) {
    return can(user, 'subjects.delete');
  }

  restore(user: User | null) {
    return can(user, 'subjects.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'subjects.forceDelete');
  }

  activate(user: User | null) {
    return can(user, 'subjects.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'subjects.deactivate');
  }
}
