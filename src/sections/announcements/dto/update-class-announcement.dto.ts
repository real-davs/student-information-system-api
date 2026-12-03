import z from 'zod';
import { createClassAnnouncementSchema } from './create-class-announcement.dto.js';

// A null publishedAt turns the post back into a draft.
export const updateClassAnnouncementSchema = createClassAnnouncementSchema.partial();

export type UpdateClassAnnouncementDto = z.infer<typeof updateClassAnnouncementSchema>;
