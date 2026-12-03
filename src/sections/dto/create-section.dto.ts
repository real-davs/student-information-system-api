import z from 'zod';
import { DayOfWeekEnum } from '../../lib/enums/day-of-week.js';

// HH:mm (-1: no seconds). `abort` skips the start and end check for a malformed time.
const timeSchema = z.iso.time({ precision: -1, abort: true });

const scheduleSchema = z
  .object({
    dayOfWeek: DayOfWeekEnum,
    startsAt: timeSchema,
    endsAt: timeSchema,
    room: z.string().trim().min(1).max(50),
  })
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    message: 'The meeting must end after it starts',
    path: ['endsAt'],
  });

export const createSectionSchema = z.object({
  termId: z.uuid(),
  subjectId: z.uuid(),
  teacherId: z.uuid().nullish(),
  code: z.string().trim().min(1).max(10),
  capacity: z.int().min(1).max(32767),
  schedules: z.array(scheduleSchema).min(1).max(20),
});

export type CreateSectionDto = z.infer<typeof createSectionSchema>;
