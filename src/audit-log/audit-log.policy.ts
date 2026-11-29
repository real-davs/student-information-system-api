import { Policy } from "@nestjs/authorization";
import { isStaff } from "../lib/record-access.js";
import type { User } from "../users/users.schema.js";

@Policy()
export class AuditLogPolicy {
  /** Registrar and admin. Becomes the `auditLog.view` permission with T4. */
  read(user: User | null) {
    return isStaff(user);
  }
}
