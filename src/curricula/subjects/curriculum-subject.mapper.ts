import type { curriculumSubjects } from '../../database/schemas/catalog/curriculum-subject.js';
import type { Subject } from '../../subjects/entities/subject.entity.js';
import type {
  CurriculumRequisite,
  CurriculumSubject,
} from './entities/curriculum-subject.entity.js';

type Row = typeof curriculumSubjects.$inferSelect;

export const toCurriculumSubject = (
  { id, curriculumId, subjectId, yearLevel, term, category }: Row,
  subject: Subject,
  requisites: CurriculumRequisite[],
): CurriculumSubject => ({
  id,
  curriculumId,
  subjectId,
  subject,
  yearLevel,
  term,
  category,
  requisites,
});
