import { Policy } from '@nestjs/authorization';
import type { User } from '../users/users.schema.js';
import { isStaff } from '../lib/record-access.js';

@Policy()
export class AuditLogPolicy {
  /** Registrar and admin. Becomes the `auditLog.view` permission with T4. */
  read(user: User | null) {
    return isStaff(user);
  }
}
