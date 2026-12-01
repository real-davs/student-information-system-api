import { termKind, type TermKindEnum } from '../lib/enums/term-kind.js';

/** No term, section or load override may allow more units than this. */
export const UNIT_LIMIT_CEILING = 24;

/** A midyear term's limit when none is set. */
export const MIDYEAR_UNIT_LIMIT = 6;

/**
 * The `defaultUnitLimit` to store. A midyear term with no limit gets
 * `MIDYEAR_UNIT_LIMIT`; moving a term away from midyear clears that default,
 * unless the request sets a limit itself.
 *
 * `requested` is undefined when the request leaves the limit out; `previous` is
 * the stored term, on an update.
 */
export const resolveUnitLimit = ({
  term,
  requested,
  previous,
}: {
  term: TermKindEnum;
  requested: number | null | undefined;
  previous?: { term: TermKindEnum; defaultUnitLimit: number | null } | undefined;
}): number | null => {
  const leftAwayFromMidyear =
    previous?.term === termKind.Midyear && term !== termKind.Midyear && requested === undefined;
  const limit = leftAwayFromMidyear
    ? null
    : requested === undefined
      ? (previous?.defaultUnitLimit ?? null)
      : requested;

  return limit === null && term === termKind.Midyear ? MIDYEAR_UNIT_LIMIT : limit;
};
