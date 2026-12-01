import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';
import { canChange, canSome, canView, owns, type RecordAccess } from '../lib/record-access.js';

@Policy()
export class ApplicationPolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return canSome(user, 'applications', 'view');
  }

  /** Also submitting: both are only ever done for yourself. */
  create(user: User | null) {
    return can(user, 'applications.createOwn');
  }

  change(user: User | null) {
    return canSome(user, 'applications', 'update') || canSome(user, 'applications', 'delete');
  }

  review(user: User | null) {
    return can(user, 'applications.startReview');
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, 'applications', access);
  }

  update(user: User | null, access: RecordAccess) {
    return canChange(user, 'applications', 'update', access);
  }

  delete(user: User | null, access: RecordAccess) {
    return canChange(user, 'applications', 'delete', access);
  }

  /** Only the owner, who gave the consent. Whether it's a draft is a 409. */
  submit(user: User | null, access: RecordAccess) {
    return owns(user, access) && can(user, 'applications.submitOwn');
  }

  /** Nobody reviews their own application, whatever else they are. */
  changeStatus(user: User | null, access: RecordAccess) {
    return can(user, 'applications.startReview') && !owns(user, access);
  }
}
