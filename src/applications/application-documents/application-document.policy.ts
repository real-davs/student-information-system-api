import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/users.schema.js';
import {
  canChange,
  canView,
  isAdmin,
  isApplicant,
  isStaff,
  ownsAsApplicant,
  type RecordAccess,
} from '../../lib/record-access.js';

@Policy()
export class ApplicationDocumentPolicy {
  // Route abilities: does the caller's role allow the action at all?
  read(user: User | null) {
    return isApplicant(user) || isStaff(user);
  }

  create(user: User | null) {
    return isApplicant(user);
  }

  change(user: User | null) {
    return isApplicant(user) || isAdmin(user);
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, access);
  }

  /** `access` is the application's: documents go on your own draft only. */
  attach(user: User | null, access: RecordAccess) {
    return access.open && ownsAsApplicant(user, access);
  }

  update(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }

  delete(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }
}
