import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';
import { canSome, canView, owns, type RecordAccess } from '../lib/record-access.js';

@Policy()
export class ApplicationPolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return canSome(user, 'applications.view');
  }

  /** For yourself, or, as a registrar, for an applicant. */
  create(user: User | null) {
    return can(user, 'applications.createOwn') || can(user, 'applications.create');
  }

  change(user: User | null) {
    return canSome(user, 'applications.update');
  }

  /** Only ever done for yourself. */
  submitSome(user: User | null) {
    return can(user, 'applications.submitOwn');
  }

  review(user: User | null) {
    return can(user, 'applications.startReview');
  }

  // Only admins delete, restore and force delete, so no record is checked.
  delete(user: User | null) {
    return can(user, 'applications.delete');
  }

  restore(user: User | null) {
    return can(user, 'applications.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'applications.forceDelete');
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, 'applications', access);
  }

  /** Whether an owner's application is still a draft is a 409, not a 403. */
  update(user: User | null, access: RecordAccess) {
    return (
      can(user, 'applications.update') ||
      (owns(user, access) && can(user, 'applications.updateOwn'))
    );
  }

  /** Only the owner, who gives the consent. Whether it's a draft is a 409. */
  submit(user: User | null, access: RecordAccess) {
    return owns(user, access) && can(user, 'applications.submitOwn');
  }

  /** Starting a review or deciding. Nobody reviews their own application. */
  changeStatus(user: User | null, access: RecordAccess) {
    return can(user, 'applications.startReview') && !owns(user, access);
  }
}
