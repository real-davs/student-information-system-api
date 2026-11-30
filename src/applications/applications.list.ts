import { eq } from 'drizzle-orm';
import z from 'zod';
import { applicant } from '../applicants/entities/applicant.entity.js';
import { applications } from '../database/schemas/applications/application.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { application } from './entities/application.entity.js';

/** `GET /applications`. Whose applications is decided by `listScope`. */
export const applicationsList = defineList<'applicant'>({
  sort: {
    createdAt: applications.createdAt,
    submittedAt: applications.submittedAt,
    intakeSchoolYear: applications.intakeSchoolYear,
  },
  defaultSort: '-createdAt',
  tiebreaker: applications.id,
  filter: {
    status: filterBy(z.enum(applicationStatus), (status) => eq(applications.status, status)),
    intakeSchoolYear: filterBy(z.coerce.number().pipe(z.int32()), (year) =>
      eq(applications.intakeSchoolYear, year),
    ),
  },
  // Anyone who sees an application may see its applicant.
  include: { applicant: () => true },
});

export const applicationListItem = application
  .extend({ applicant: applicant.optional() })
  .meta({ id: 'ApplicationListItem' });

export type ApplicationListItem = z.infer<typeof applicationListItem>;
