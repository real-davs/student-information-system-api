import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Only the registrar. */
@Policy()
export class EnrollmentStatusPolicy {
  read(user: User | null) {
    return can(user, 'enrollmentStatus.view');
  }
}
