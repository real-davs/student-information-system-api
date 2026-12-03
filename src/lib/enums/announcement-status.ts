import z from 'zod';

/** Computed from the publish time, never stored. */
export const announcementStatus = {
  Draft: 'draft',
  Scheduled: 'scheduled',
  Published: 'published',
} as const;

export const AnnouncementStatusEnum = z.enum(announcementStatus);

export type AnnouncementStatusEnum = z.infer<typeof AnnouncementStatusEnum>;
