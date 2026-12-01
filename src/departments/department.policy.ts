import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Departments have no owner, so every check is the caller's permission alone. */
@Policy()
export class DepartmentPolicy {
  view(user: User | null) {
    return can(user, 'departments.view');
  }

  create(user: User | null) {
    return can(user, 'departments.create');
  }

  /** Changing the fields and the logo. */
  update(user: User | null) {
    return can(user, 'departments.update');
  }

  delete(user: User | null) {
    return can(user, 'departments.delete');
  }

  restore(user: User | null) {
    return can(user, 'departments.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'departments.forceDelete');
  }

  activate(user: User | null) {
    return can(user, 'departments.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'departments.deactivate');
  }

  assignHead(user: User | null) {
    return can(user, 'departments.assignHead');
  }
}
