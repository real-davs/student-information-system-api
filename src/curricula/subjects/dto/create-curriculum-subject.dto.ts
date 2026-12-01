import z from 'zod';
import { SubjectCategoryEnum } from '../../../lib/enums/subject-category.js';
import { TermKindEnum } from '../../../lib/enums/term-kind.js';
import { YearLevelEnum } from '../../../lib/enums/year-level.js';

export const curriculumSubjectPlacement = z.object({
  yearLevel: YearLevelEnum,
  term: TermKindEnum,
  category: SubjectCategoryEnum,
});

export const createCurriculumSubjectSchema = curriculumSubjectPlacement.extend({
  /** An active subject, not already in the curriculum. */
  subjectId: z.uuid(),
});

export type CreateCurriculumSubjectDto = z.infer<typeof createCurriculumSubjectSchema>;
