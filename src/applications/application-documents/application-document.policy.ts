import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';
import { canChange, canSome, canView, owns, type RecordAccess } from '../../lib/record-access.js';

@Policy()
export class ApplicationDocumentPolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return canSome(user, 'applicationDocuments', 'view');
  }

  create(user: User | null) {
    return can(user, 'applicationDocuments.createOwn');
  }

  change(user: User | null) {
    return (
      canSome(user, 'applicationDocuments', 'update') ||
      canSome(user, 'applicationDocuments', 'delete')
    );
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, 'applicationDocuments', access);
  }

  /** `access` is the application's: documents go on your own draft only. */
  attach(user: User | null, access: RecordAccess) {
    return access.open && owns(user, access) && can(user, 'applicationDocuments.createOwn');
  }

  update(user: User | null, access: RecordAccess) {
    return canChange(user, 'applicationDocuments', 'update', access);
  }

  delete(user: User | null, access: RecordAccess) {
    return canChange(user, 'applicationDocuments', 'delete', access);
  }
}
