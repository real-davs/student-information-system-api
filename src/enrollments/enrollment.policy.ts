import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

@Policy()
export class EnrollmentPolicy {
  /** Which enrollments, `enrollmentScope` decides. */
  view(user: User | null) {
    return (
      can(user, 'enrollments.view') ||
      can(user, 'enrollments.viewOwn') ||
      can(user, 'enrollments.viewTaught')
    );
  }

  create(user: User | null) {
    return can(user, 'enrollments.create');
  }

  drop(user: User | null) {
    return can(user, 'enrollments.drop');
  }
}
