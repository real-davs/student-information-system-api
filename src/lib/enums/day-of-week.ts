import z from 'zod';

/** Monday first: PostgreSQL sorts an enum in its declared order. */
export const dayOfWeek = {
  Monday: 'monday',
  Tuesday: 'tuesday',
  Wednesday: 'wednesday',
  Thursday: 'thursday',
  Friday: 'friday',
  Saturday: 'saturday',
  Sunday: 'sunday',
} as const;

export const DayOfWeekEnum = z.enum(dayOfWeek);

export type DayOfWeekEnum = z.infer<typeof DayOfWeekEnum>;
