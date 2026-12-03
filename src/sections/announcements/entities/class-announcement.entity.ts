import z from 'zod';
import { AnnouncementStatusEnum } from '../../../lib/enums/announcement-status.js';

export const classAnnouncement = z
  .object({
    id: z.uuid(),
    sectionId: z.uuid(),
    title: z.string(),
    body: z.string(),
    postedBy: z.uuid().describe("The author, kept when the section's teacher changes."),
    publishedAt: z.iso.datetime().nullable().describe('Null for a draft.'),
    status: AnnouncementStatusEnum,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    deletedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'ClassAnnouncement' });

export type ClassAnnouncement = z.infer<typeof classAnnouncement>;
