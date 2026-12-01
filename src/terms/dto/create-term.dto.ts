import z from 'zod';
import { TermKindEnum } from '../../lib/enums/term-kind.js';
import { UNIT_LIMIT_CEILING } from '../unit-limit.js';

export const ENDS_BEFORE_START_MESSAGE = 'The term must end after it starts';

/** The fields, without the cross-field check, so the update can be partial. */
export const termFields = z.object({
  schoolYear: z.int().min(2000).max(2100),
  term: TermKindEnum,
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  defaultUnitLimit: z
    .int()
    .min(1)
    .max(UNIT_LIMIT_CEILING)
    .nullish()
    .describe('Leave out or null for none; a midyear term then gets 6.'),
});

export const createTermSchema = termFields.refine(({ startsOn, endsOn }) => endsOn > startsOn, {
  message: ENDS_BEFORE_START_MESSAGE,
  path: ['endsOn'],
});

export type CreateTermDto = z.infer<typeof createTermSchema>;
