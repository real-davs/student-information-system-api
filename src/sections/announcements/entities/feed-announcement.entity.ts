import z from 'zod';
import { classAnnouncement } from './class-announcement.entity.js';

/** An announcement in a student's feed, labelled with its class. */
export const feedAnnouncement = classAnnouncement
  .extend({
    section: z.object({
      id: z.uuid(),
      code: z.string(),
      subject: z.object({ id: z.uuid(), code: z.string(), title: z.string() }),
    }),
  })
  .meta({ id: 'FeedAnnouncement' });

export type FeedAnnouncement = z.infer<typeof feedAnnouncement>;
