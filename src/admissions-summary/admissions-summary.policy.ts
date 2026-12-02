import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

@Policy()
export class AdmissionsSummaryPolicy {
  /** Staff only: an applicant's `viewOwn` doesn't count. */
  read(user: User | null) {
    return can(user, 'applications.view');
  }
}
