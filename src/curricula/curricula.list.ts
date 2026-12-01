import { eq } from 'drizzle-orm';
import z from 'zod';
import { curricula } from '../database/schemas/catalog/curriculum.js';
import { CurriculumStatusEnum } from '../lib/enums/curriculum-status.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

/** `GET /curricula`: the newest intake year first. */
export const curriculaList = defineList<'course' | 'curriculumSubjects'>({
  sort: {
    intakeSchoolYear: curricula.intakeSchoolYear,
    createdAt: curricula.createdAt,
  },
  defaultSort: '-intakeSchoolYear',
  tiebreaker: curricula.id,
  filter: {
    courseId: filterBy(z.uuid(), (id) => eq(curricula.courseId, id)),
    intakeSchoolYear: filterBy(z.coerce.number().pipe(z.int().min(2000).max(2100)), (year) =>
      eq(curricula.intakeSchoolYear, year),
    ),
    status: filterBy(CurriculumStatusEnum, (status) => eq(curricula.status, status)),
  },
  include: {
    course: (caller) => can(caller, 'courses.view'),
    curriculumSubjects: (caller) => can(caller, 'curriculumSubjects.view'),
  },
});
