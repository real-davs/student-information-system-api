import z from 'zod';

/** Which part of the school year a term is. */
export const termKind = {
  First: 'first',
  Second: 'second',
  Midyear: 'midyear',
} as const;

export const TermKindEnum = z.enum(termKind);

export type TermKindEnum = z.infer<typeof TermKindEnum>;
