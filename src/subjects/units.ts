import z from 'zod';

/** 0 to 99, with at most one decimal place. */
export const unitsSchema = z
  .number()
  .min(0)
  .max(99)
  .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, {
    message: 'Use at most one decimal place',
  });

/** Rounds to one decimal place, so 0.1 + 0.2 is stored as 0.3. */
export const toTenths = (value: number): number => Math.round(value * 10) / 10;

export const totalUnits = (lectureUnits: number, laboratoryUnits: number): number =>
  toTenths(lectureUnits + laboratoryUnits);

export const NO_UNITS_MESSAGE = 'Lecture and laboratory units together must be more than 0';
