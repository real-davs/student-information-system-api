import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';
import { canChange, canSome, canView, owns, type RecordAccess } from '../../lib/record-access.js';

@Policy()
export class ApplicationDocumentPolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return canSome(user, 'applicationDocuments.view');
  }

  /** For your own application, or, as a registrar, for an applicant's. */
  create(user: User | null) {
    return can(user, 'applicationDocuments.createOwn') || can(user, 'applicationDocuments.create');
  }

  remove(user: User | null) {
    return canSome(user, 'applicationDocuments.delete');
  }

  check(user: User | null) {
    return can(user, 'applicationDocuments.verify');
  }

  // Only admins restore and force delete, so no record is checked.
  restore(user: User | null) {
    return can(user, 'applicationDocuments.restore');
  }

  forceDelete(user: User | null) {
    return can(user, 'applicationDocuments.forceDelete');
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, 'applicationDocuments', access);
  }

  /**
   * `access` is the application's. The owner uploads to their draft, and after
   * submission only replaces a rejected document. Which status allows what is a
   * 409 from the repository (`replacement-not-allowed`, `application-decided`).
   */
  attach(user: User | null, access: RecordAccess) {
    return (
      can(user, 'applicationDocuments.create') ||
      (owns(user, access) &&
        can(
          user,
          access.open ? 'applicationDocuments.createOwn' : 'applicationDocuments.replaceOwn',
        ))
    );
  }

  /** The owner only while the application is a draft. */
  delete(user: User | null, access: RecordAccess) {
    return canChange(user, 'applicationDocuments.delete', access);
  }

  /** Nobody checks the documents of their own application. */
  verify(user: User | null, access: RecordAccess) {
    return can(user, 'applicationDocuments.verify') && !owns(user, access);
  }
}
