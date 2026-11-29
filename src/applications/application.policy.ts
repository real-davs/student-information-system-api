import { Policy } from "@nestjs/authorization";
import {
  canChange,
  canView,
  isAdmin,
  isApplicant,
  isStaff,
  ownsAsApplicant,
  type RecordAccess,
} from "../lib/record-access.js";
import type { User } from "../users/users.schema.js";

@Policy()
export class ApplicationPolicy {
  // Route abilities: does the caller's role allow the action at all?
  read(user: User | null) {
    return isApplicant(user) || isStaff(user);
  }

  /** Also submitting: both are only ever done for yourself. */
  create(user: User | null) {
    return isApplicant(user);
  }

  change(user: User | null) {
    return isApplicant(user) || isAdmin(user);
  }

  review(user: User | null) {
    return isStaff(user);
  }

  // Record abilities, checked by the service.
  view(user: User | null, access: RecordAccess) {
    return canView(user, access);
  }

  update(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }

  delete(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }

  /** Only the owner, who gave the consent. Whether it's a draft is a 409. */
  submit(user: User | null, access: RecordAccess) {
    return ownsAsApplicant(user, access);
  }

  /** Nobody reviews their own application, whatever else they are. */
  changeStatus(user: User | null, access: RecordAccess) {
    return isStaff(user) && user?.id !== access.ownerId;
  }
}
