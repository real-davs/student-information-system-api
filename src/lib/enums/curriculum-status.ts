import z from 'zod';

/** Only a draft can be edited; a published curriculum is locked for good. */
export const curriculumStatus = {
  Draft: 'draft',
  Proposed: 'proposed',
  Published: 'published',
} as const;

export const CurriculumStatusEnum = z.enum(curriculumStatus);

export type CurriculumStatusEnum = z.infer<typeof CurriculumStatusEnum>;
