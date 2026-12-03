import { eq } from 'drizzle-orm';
import z from 'zod';
import { classAnnouncements } from '../../database/schemas/sections/class-announcement.js';
import { defineList, filterBy } from '../../lib/list-query.js';
import { can } from '../../lib/permissions.js';

/** `GET /sections/:sectionId/announcements`. Drafts come last. */
export const classAnnouncementsList = defineList({
  sort: {
    publishedAt: classAnnouncements.publishedAt,
    createdAt: classAnnouncements.createdAt,
  },
  defaultSort: '-publishedAt,-createdAt',
  tiebreaker: classAnnouncements.id,
  trashed: {
    table: classAnnouncements,
    allowed: (caller) => can(caller, 'classAnnouncements.restore'),
  },
});

/** `GET /students/me/announcements`. */
export const announcementFeedList = defineList({
  sort: { publishedAt: classAnnouncements.publishedAt },
  defaultSort: '-publishedAt',
  tiebreaker: classAnnouncements.id,
  filter: {
    sectionId: filterBy(z.uuid(), (id) => eq(classAnnouncements.sectionId, id)),
  },
});
