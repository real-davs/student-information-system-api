import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';
import { owns, type RecordAccess } from '../../lib/record-access.js';

/** Registrar only: the route refuses everyone else (403) before any lookup. */
@Policy()
export class DecisionPolicy {
  read(user: User | null) {
    return can(user, 'applicationDecisions.view');
  }

  create(user: User | null) {
    return can(user, 'applicationDecisions.create');
  }

  /** Checked by the service: nobody decides their own application. */
  decide(user: User | null, access: Pick<RecordAccess, 'ownerId'>) {
    return this.create(user) && !owns(user, access);
  }
}
