import type { classAnnouncements } from '../../database/schemas/sections/class-announcement.js';
import type { ClassAnnouncement } from './entities/class-announcement.entity.js';
import type { FeedAnnouncement } from './entities/feed-announcement.entity.js';
import {
  announcementStatus,
  type AnnouncementStatusEnum,
} from '../../lib/enums/announcement-status.js';

export type ClassAnnouncementRow = typeof classAnnouncements.$inferSelect;

const statusAt = (publishedAt: Date | null, now: Date): AnnouncementStatusEnum => {
  if (publishedAt === null) return announcementStatus.Draft;
  return publishedAt <= now ? announcementStatus.Published : announcementStatus.Scheduled;
};

export const toClassAnnouncement = (
  {
    id,
    sectionId,
    title,
    body,
    postedBy,
    publishedAt,
    createdAt,
    updatedAt,
    deletedAt,
  }: ClassAnnouncementRow,
  now: Date,
): ClassAnnouncement => ({
  id,
  sectionId,
  title,
  body,
  postedBy,
  publishedAt: publishedAt?.toISOString() ?? null,
  status: statusAt(publishedAt, now),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
  deletedAt: deletedAt?.toISOString() ?? null,
});

export const toFeedAnnouncement = (
  row: ClassAnnouncementRow,
  section: FeedAnnouncement['section'],
  now: Date,
): FeedAnnouncement => ({ ...toClassAnnouncement(row, now), section });
