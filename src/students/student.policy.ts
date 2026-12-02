import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

/** The registrar manages students; a student reads only their own record, through `me`. */
@Policy()
export class StudentPolicy {
  view(user: User | null) {
    return can(user, 'students.view');
  }

  viewOwn(user: User | null) {
    return can(user, 'students.viewOwn');
  }

  update(user: User | null) {
    return can(user, 'students.update');
  }

  changeCurriculum(user: User | null) {
    return can(user, 'students.changeCurriculum');
  }

  consent(user: User | null) {
    return can(user, 'students.consent');
  }
}
