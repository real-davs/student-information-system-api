import type { Course } from '../courses/entities/course.entity.js';
import type { curricula } from '../database/schemas/catalog/curriculum.js';
import type { Curriculum } from './entities/curriculum.entity.js';
import type { CurriculumSubject } from './subjects/entities/curriculum-subject.entity.js';

type Row = typeof curricula.$inferSelect;

/** The response shape. `course` and `curriculumSubjects` are added only when loaded. */
export const toCurriculum = (
  { id, courseId, intakeSchoolYear, status, proposedBy, publishedBy, publishedAt }: Row,
  related: { course?: Course; curriculumSubjects?: CurriculumSubject[] } = {},
): Curriculum => ({
  id,
  courseId,
  intakeSchoolYear,
  status,
  proposedBy,
  publishedBy,
  publishedAt: publishedAt?.toISOString() ?? null,
  ...(related.course && { course: related.course }),
  ...(related.curriculumSubjects && { curriculumSubjects: related.curriculumSubjects }),
});
