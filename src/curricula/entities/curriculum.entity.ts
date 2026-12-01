import z from 'zod';
import { course } from '../../courses/entities/course.entity.js';
import { CurriculumStatusEnum } from '../../lib/enums/curriculum-status.js';
import { curriculumSubject } from '../subjects/entities/curriculum-subject.entity.js';

export const curriculum = z
  .object({
    id: z.uuid(),
    courseId: z.uuid(),
    intakeSchoolYear: z
      .int()
      .describe('The school year of the students it is for: 2025 for 2025–2026.'),
    /** Only a draft can be edited; a published curriculum is locked. */
    status: CurriculumStatusEnum,
    proposedBy: z.uuid().nullable(),
    publishedBy: z.uuid().nullable(),
    publishedAt: z.iso.datetime().nullable(),
    course: course.optional().describe('With `include=course`.'),
    curriculumSubjects: z
      .array(curriculumSubject)
      .optional()
      .describe('With `include=curriculumSubjects`, and always on `GET /curricula/:id`.'),
  })
  .meta({ id: 'Curriculum' });

export type Curriculum = z.infer<typeof curriculum>;
