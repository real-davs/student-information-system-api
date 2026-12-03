import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

@Policy()
export class LoadOverridePolicy {
  view(user: User | null) {
    return can(user, 'loadOverrides.view');
  }

  create(user: User | null) {
    return can(user, 'loadOverrides.create');
  }

  update(user: User | null) {
    return can(user, 'loadOverrides.update');
  }
}
