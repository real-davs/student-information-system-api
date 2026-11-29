import { Policy } from '@nestjs/authorization';
import type { User } from '../users/users.schema.js';
import { can } from '../lib/permissions.js';

@Policy()
export class AuditLogPolicy {
  read(user: User | null) {
    return can(user, 'auditLog.view');
  }
}
