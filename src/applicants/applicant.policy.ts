import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';
import { canChange, canSome, canView, type RecordAccess } from '../lib/record-access.js';

@Policy()
export class ApplicantPolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return canSome(user, 'applicants.view');
  }

  create(user: User | null) {
    return can(user, 'applicants.createOwn');
  }

  change(user: User | null) {
    return canSome(user, 'applicants.update');
  }

  // Only admins delete, restore and force delete, so no record is checked.
  delete(user: User | null) {
    return can(user, 'applicants.delete');
  }

  restore(user: User | null) {
    return can(user, 'applicants.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'applicants.forceDelete');
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, 'applicants', access);
  }

  update(user: User | null, access: RecordAccess) {
    return canChange(user, 'applicants.update', access);
  }
}
