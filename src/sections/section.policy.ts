import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Staff only for now, so every check is the caller's permission alone. */
@Policy()
export class SectionPolicy {
  view(user: User | null) {
    return can(user, 'sections.view');
  }

  create(user: User | null) {
    return can(user, 'sections.create');
  }

  update(user: User | null) {
    return can(user, 'sections.update');
  }

  delete(user: User | null) {
    return can(user, 'sections.delete');
  }

  restore(user: User | null) {
    return can(user, 'sections.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'sections.forceDelete');
  }

  assignTeacher(user: User | null) {
    return can(user, 'sections.assignTeacher');
  }
}
