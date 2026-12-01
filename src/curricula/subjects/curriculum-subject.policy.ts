import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** A curriculum's subjects and their requisites. Requisites change with `update`. */
@Policy()
export class CurriculumSubjectPolicy {
  view(user: User | null) {
    return can(user, 'curriculumSubjects.view');
  }

  create(user: User | null) {
    return can(user, 'curriculumSubjects.create');
  }

  update(user: User | null) {
    return can(user, 'curriculumSubjects.update');
  }

  delete(user: User | null) {
    return can(user, 'curriculumSubjects.delete');
  }
}
