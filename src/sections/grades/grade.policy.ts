import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Whether the caller is the section's teacher. */
export type SectionGradesAccess = { taught: boolean };

@Policy()
export class GradePolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return can(user, 'grades.view');
  }

  write(user: User | null) {
    return can(user, 'grades.create') && can(user, 'grades.update');
  }

  submit(user: User | null) {
    return can(user, 'grades.submit');
  }

  unlock(user: User | null) {
    return can(user, 'grades.unlock');
  }

  // Record abilities, checked by the service.
  /** The registrar, who can unlock, reads any section's. */
  readSection(user: User | null, { taught }: SectionGradesAccess) {
    return this.read(user) && (taught || this.unlock(user));
  }

  writeSection(user: User | null, { taught }: SectionGradesAccess) {
    return this.write(user) && taught;
  }

  submitSection(user: User | null, { taught }: SectionGradesAccess) {
    return this.submit(user) && taught;
  }
}
