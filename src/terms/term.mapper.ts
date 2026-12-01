import type { terms } from '../database/schemas/catalog/term.js';
import type { Term } from './entities/term.entity.js';

type Row = typeof terms.$inferSelect;

export const toTerm = ({
  id,
  schoolYear,
  term,
  startsOn,
  endsOn,
  defaultUnitLimit,
  isCurrent,
}: Row): Term => ({ id, schoolYear, term, startsOn, endsOn, defaultUnitLimit, isCurrent });
