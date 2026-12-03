import z from 'zod';

export const createClassAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  publishedAt: z.iso
    .datetime()
    .nullish()
    .describe('UTC. Null makes a draft, a future time schedules, and a past time becomes now.'),
});

export type CreateClassAnnouncementDto = z.infer<typeof createClassAnnouncementSchema>;
