import { Policy } from "@nestjs/authorization";
import {
  canChange,
  canView,
  isAdmin,
  isApplicant,
  isStaff,
  type RecordAccess,
} from "../lib/record-access.js";
import type { User } from "../users/users.schema.js";

@Policy()
export class ApplicantPolicy {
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

  update(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }

  delete(user: User | null, access: RecordAccess) {
    return canChange(user, access);
  }
}
