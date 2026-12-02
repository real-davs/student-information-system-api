import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Only the registrar. All are route abilities, so anyone else is refused before any lookup. */
@Policy()
export class StudentRequirementPolicy {
  read(user: User | null) {
    return can(user, 'studentRequirements.view');
  }

  sync(user: User | null) {
    return can(user, 'studentRequirements.sync');
  }

  upload(user: User | null) {
    return can(user, 'studentRequirements.upload');
  }

  review(user: User | null) {
    return can(user, 'studentRequirements.review');
  }
}
