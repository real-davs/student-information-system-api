import { UNIT_LIMIT_CEILING } from '../terms/unit-limit.js';

/** Units are added in tenths: whole numbers, so sums are exact. */
export type CountableSubject = { units: number; countsTowardLoad: boolean };

/** The subjects' units in tenths, without those that don't count toward the load (PE, NSTP). */
export const countedTenths = (subjects: CountableSubject[]): number =>
  subjects
    .filter(({ countsTowardLoad }) => countsTowardLoad)
    .reduce((total, { units }) => total + Math.round(units * 10), 0);

/**
 * The student's limit for the term, in tenths: the load override, else the term's
 * own limit, else the prescribed load; never above the ceiling.
 */
export const unitLimitTenths = ({
  override,
  termDefault,
  prescribedTenths,
}: {
  override: number | null;
  termDefault: number | null;
  prescribedTenths: number;
}): number => {
  const units = override ?? termDefault;
  return Math.min(units === null ? prescribedTenths : units * 10, UNIT_LIMIT_CEILING * 10);
};
