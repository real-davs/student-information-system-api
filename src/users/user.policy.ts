import { Policy } from '@nestjs/authorization';
import type { User } from './entities/user.entity.js';
import { can } from '../lib/permissions.js';

@Policy()
export class UserPolicy {
  create(user: User | null) {
    return can(user, 'users.create');
  }

  list(user: User | null) {
    return can(user, 'users.view');
  }

  /** Everyone reaches their own account. */
  view(user: User | null, id: string) {
    return user?.id === id || can(user, 'users.view');
  }

  update(user: User | null, id: string) {
    return user?.id === id || can(user, 'users.update');
  }

  assignRole(user: User | null) {
    return can(user, 'users.assignRole');
  }

  activate(user: User | null) {
    return can(user, 'users.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'users.deactivate');
  }
}
