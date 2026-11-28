import { Policy } from "@nestjs/authorization";
import { role } from "../lib/enums/role.js";
import { hasRole } from "../users/has-role.js";
import type { User } from "../users/users.schema.js";

/**
 * Applicants, applications and documents have no owner yet, so only admins may
 * use them. Replaced by one policy per record once they do.
 */
@Policy()
export class ApplicantRecordsPolicy {
  manage(user: User | null) {
    return hasRole(user, role.Admin);
  }
}
