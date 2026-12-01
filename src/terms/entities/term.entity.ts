import z from 'zod';
import { TermKindEnum } from '../../lib/enums/term-kind.js';

export const term = z
  .object({
    id: z.uuid(),
    schoolYear: z.int().describe('The year the school year starts: 2025 for 2025–2026.'),
    term: TermKindEnum,
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    defaultUnitLimit: z
      .int()
      .nullable()
      .describe('The most units a student may take. A midyear term defaults to 6.'),
    /** At most one term is current, set through `POST /terms/:id/current`. */
    isCurrent: z.boolean(),
  })
  .meta({ id: 'Term' });

export type Term = z.infer<typeof term>;
