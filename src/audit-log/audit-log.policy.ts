import { Policy } from '@nestjs/authorization';
import type { User } from '../users/entities/user.entity.js';
import { can } from '../lib/permissions.js';

@Policy()
export class AuditLogPolicy {
  read(user: User | null) {
    return can(user, 'auditLog.view');
  }
}
