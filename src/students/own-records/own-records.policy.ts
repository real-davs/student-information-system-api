import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Route abilities only: the service finds the student by the caller's own account. */
@Policy()
export class OwnRecordsPolicy {
  schedule(user: User | null) {
    return can(user, 'enrollments.viewOwn');
  }

  grades(user: User | null) {
    return can(user, 'grades.viewOwn');
  }

  attendance(user: User | null) {
    return can(user, 'attendance.viewOwn');
  }

  requirements(user: User | null) {
    return can(user, 'studentRequirements.viewOwn');
  }

  enrollmentStatus(user: User | null) {
    return can(user, 'enrollmentStatus.viewOwn');
  }

  curriculum(user: User | null) {
    return can(user, 'curricula.viewOwn');
  }
}
