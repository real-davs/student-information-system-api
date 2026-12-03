import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Whether the caller is the section's teacher. */
export type SectionAttendanceAccess = { taught: boolean };

@Policy()
export class AttendancePolicy {
  // Route abilities: do the caller's permissions allow the action at all?
  read(user: User | null) {
    return can(user, 'attendance.view');
  }

  record(user: User | null) {
    return can(user, 'attendance.record');
  }

  // Record abilities, checked by the service.
  /** The registrar, who sees every enrollment, reads any section's. */
  readSection(user: User | null, { taught }: SectionAttendanceAccess) {
    return this.read(user) && (taught || can(user, 'enrollments.view'));
  }

  recordSection(user: User | null, { taught }: SectionAttendanceAccess) {
    return this.record(user) && taught;
  }
}
