import z from 'zod';
import { DayOfWeekEnum } from '../../lib/enums/day-of-week.js';
import { subject } from '../../subjects/entities/subject.entity.js';
import { teacher } from '../../teachers/entities/teacher.entity.js';
import { term } from '../../terms/entities/term.entity.js';

export const sectionSchedule = z
  .object({
    dayOfWeek: DayOfWeekEnum,
    startsAt: z.string().describe('`HH:mm`.'),
    endsAt: z.string().describe('`HH:mm`.'),
    room: z.string(),
  })
  .meta({ id: 'SectionSchedule' });

export const section = z
  .object({
    id: z.uuid(),
    termId: z.uuid(),
    subjectId: z.uuid(),
    /** Changes only through `POST /sections/:id/assign-teacher`. */
    teacherId: z.uuid().nullable(),
    code: z.string().describe('Unique per term and subject.'),
    capacity: z.int(),
    gradesSubmittedAt: z.iso.datetime().nullable().describe('When the grades were locked.'),
    deletedAt: z.iso.datetime().nullable(),
    schedules: z.array(sectionSchedule).describe('Ordered by day, then start time.'),
    term: term.optional().describe('With `include=term`.'),
    subject: subject.optional().describe('With `include=subject`.'),
    teacher: teacher.optional().describe('With `include=teacher`.'),
  })
  .meta({ id: 'Section' });

export type SectionSchedule = z.infer<typeof sectionSchedule>;
export type Section = z.infer<typeof section>;
