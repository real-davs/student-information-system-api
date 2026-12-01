import z from 'zod';
import { RequisiteTypeEnum } from '../../../lib/enums/requisite-type.js';
import { SubjectCategoryEnum } from '../../../lib/enums/subject-category.js';
import { TermKindEnum } from '../../../lib/enums/term-kind.js';
import { YearLevelEnum } from '../../../lib/enums/year-level.js';
import { subject } from '../../../subjects/entities/subject.entity.js';

export const curriculumRequisite = z
  .object({
    /** The curriculum subject required, in the same curriculum. */
    requisiteId: z.uuid(),
    type: RequisiteTypeEnum,
  })
  .meta({ id: 'CurriculumRequisite' });

export type CurriculumRequisite = z.infer<typeof curriculumRequisite>;

export const curriculumSubject = z
  .object({
    id: z.uuid(),
    curriculumId: z.uuid(),
    subjectId: z.uuid(),
    subject,
    yearLevel: YearLevelEnum,
    term: TermKindEnum,
    category: SubjectCategoryEnum,
    /** What this subject requires. */
    requisites: z.array(curriculumRequisite),
  })
  .meta({ id: 'CurriculumSubject' });

export type CurriculumSubject = z.infer<typeof curriculumSubject>;
