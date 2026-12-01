import { eq } from 'drizzle-orm';
import z from 'zod';
import { terms } from '../database/schemas/catalog/term.js';
import { TermKindEnum } from '../lib/enums/term-kind.js';
import { defineList, filterBy } from '../lib/list-query.js';

/** `GET /terms`: newest school year first, then the latest start. */
export const termsList = defineList({
  sort: {
    schoolYear: terms.schoolYear,
    startsOn: terms.startsOn,
    createdAt: terms.createdAt,
  },
  defaultSort: '-schoolYear,-startsOn',
  tiebreaker: terms.id,
  filter: {
    schoolYear: filterBy(z.coerce.number().pipe(z.int().min(2000).max(2100)), (year) =>
      eq(terms.schoolYear, year),
    ),
    term: filterBy(TermKindEnum, (kind) => eq(terms.term, kind)),
    isCurrent: filterBy(z.stringbool(), (current) => eq(terms.isCurrent, current)),
  },
});
