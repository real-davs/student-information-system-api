import { eq } from 'drizzle-orm';
import z from 'zod';
import { matchesSearch, searchTerm } from '../applicants/applicants.list.js';
import { applicant } from '../applicants/entities/applicant.entity.js';
import { course } from '../courses/entities/course.entity.js';
import { applications } from '../database/schemas/applications/application.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';
import { canSome } from '../lib/record-access.js';
import { application } from './entities/application.entity.js';

export type ApplicationInclude = 'applicant' | 'course';

/**
 * `GET /applications`, and the includes of `GET /applications/:id`. Whose
 * applications is decided by `listScope`. The search needs the repository to
 * join each application's applicant.
 */
export const applicationsList = defineList<ApplicationInclude>({
  sort: {
    intakeSchoolYear: applications.intakeSchoolYear,
    status: applications.status,
    submittedAt: applications.submittedAt,
    createdAt: applications.createdAt,
  },
  defaultSort: '-createdAt',
  tiebreaker: applications.id,
  filter: {
    applicantId: filterBy(z.uuid(), (id) => eq(applications.applicantId, id)),
    courseId: filterBy(z.uuid(), (id) => eq(applications.courseId, id)),
    intakeSchoolYear: filterBy(z.coerce.number().pipe(z.int().min(2000).max(2100)), (year) =>
      eq(applications.intakeSchoolYear, year),
    ),
    status: filterBy(z.enum(applicationStatus), (status) => eq(applications.status, status)),
    // By the applicant's name or email. Only for those who may list applicants,
    // so it can't reveal whether a name exists.
    search: filterBy(searchTerm, matchesSearch, (caller) => can(caller, 'applicants.view')),
  },
  // Each only if the caller may read it. The repository also leaves out the rows
  // they couldn't read on their own.
  include: {
    applicant: (caller) => canSome(caller, 'applicants.view'),
    course: (caller) => can(caller, 'courses.view') || can(caller, 'courses.viewActive'),
  },
  trashed: { table: applications, allowed: (caller) => can(caller, 'applications.restore') },
});

/** An application as the list and show routes return it. */
export const applicationDetail = application
  .extend({
    documentsCount: z.int32(),
    verifiedDocumentsCount: z.int32(),
    applicant: applicant.optional(),
    course: course.optional(),
  })
  .meta({ id: 'ApplicationDetail' });

export type ApplicationDetail = z.infer<typeof applicationDetail>;
