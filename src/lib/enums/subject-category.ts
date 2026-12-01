import z from 'zod';

/** How a curriculum counts a subject. */
export const subjectCategory = {
  GeneralEducation: 'general-education',
  Major: 'major',
} as const;

export const SubjectCategoryEnum = z.enum(subjectCategory);

export type SubjectCategoryEnum = z.infer<typeof SubjectCategoryEnum>;
