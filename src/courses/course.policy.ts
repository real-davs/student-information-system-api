import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/**
 * Courses have no owner, so every check is the caller's permission alone.
 * Applicants read active courses only, to choose one when applying: the service
 * narrows what they see.
 */
@Policy()
export class CoursePolicy {
  view(user: User | null) {
    return can(user, 'courses.view') || can(user, 'courses.viewActive');
  }

  create(user: User | null) {
    return can(user, 'courses.create');
  }

  update(user: User | null) {
    return can(user, 'courses.update');
  }

  delete(user: User | null) {
    return can(user, 'courses.delete');
  }

  restore(user: User | null) {
    return can(user, 'courses.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'courses.forceDelete');
  }

  activate(user: User | null) {
    return can(user, 'courses.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'courses.deactivate');
  }
}
