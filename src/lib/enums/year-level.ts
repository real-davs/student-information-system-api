import z from 'zod';

/** A student's year, and the year a curriculum places a subject in. */
export const yearLevel = {
  First: 'first',
  Second: 'second',
  Third: 'third',
  Fourth: 'fourth',
  Fifth: 'fifth',
} as const;

export const YearLevelEnum = z.enum(yearLevel);

export type YearLevelEnum = z.infer<typeof YearLevelEnum>;
