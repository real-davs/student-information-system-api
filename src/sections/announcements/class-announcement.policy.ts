import { Policy } from '@nestjs/authorization';
import type { User } from '../../users/entities/user.entity.js';
import { can } from '../../lib/permissions.js';

/** Whether the caller is the section's teacher, or a student enrolled in it. */
export type SectionAnnouncementsAccess = { taught: boolean; enrolled: boolean };

@Policy()
export class ClassAnnouncementPolicy {
  // Route abilities: do the caller's permissions allow the action at all?

  view(user: User | null) {
    return can(user, 'classAnnouncements.view');
  }

  /** Students only: teachers read each section's list. */
  viewFeed(user: User | null) {
    return this.view(user) && can(user, 'students.viewOwn');
  }

  create(user: User | null) {
    return can(user, 'classAnnouncements.create');
  }

  update(user: User | null) {
    return can(user, 'classAnnouncements.update');
  }

  delete(user: User | null) {
    return can(user, 'classAnnouncements.delete');
  }

  restore(user: User | null) {
    return can(user, 'classAnnouncements.restore');
  }

  // Record abilities, checked by the service.

  viewSection(user: User | null, { taught, enrolled }: SectionAnnouncementsAccess) {
    return this.view(user) && (taught || enrolled);
  }

  /** The section's current teacher manages every post in it, whoever wrote it. */
  manageSection(user: User | null, { taught }: SectionAnnouncementsAccess) {
    return this.view(user) && taught;
  }
}
