import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** Staff manage every teacher; a teacher reads only their own record, through `me`. */
@Policy()
export class TeacherPolicy {
  view(user: User | null) {
    return can(user, 'teachers.view');
  }

  viewOwn(user: User | null) {
    return can(user, 'teachers.viewOwn');
  }

  create(user: User | null) {
    return can(user, 'teachers.create');
  }

  update(user: User | null) {
    return can(user, 'teachers.update');
  }

  delete(user: User | null) {
    return can(user, 'teachers.delete');
  }

  restore(user: User | null) {
    return can(user, 'teachers.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'teachers.forceDelete');
  }

  activate(user: User | null) {
    return can(user, 'teachers.activate');
  }

  deactivate(user: User | null) {
    return can(user, 'teachers.deactivate');
  }
}
