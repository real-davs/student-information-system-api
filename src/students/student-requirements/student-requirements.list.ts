import { eq } from 'drizzle-orm';
import z from 'zod';
import { requirements } from '../../database/schemas/catalog/requirement.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { studentRequirementStatus } from '../../lib/enums/student-requirement-status.js';
import { defineList, filterBy } from '../../lib/list-query.js';

/** `GET /students/:id/requirements`. The repository joins the catalog item, for its code. */
export const studentRequirementsList = defineList({
  sort: {
    code: requirements.code,
    status: studentRequirements.status,
    createdAt: studentRequirements.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: studentRequirements.id,
  filter: {
    status: filterBy(z.enum(studentRequirementStatus), (status) =>
      eq(studentRequirements.status, status),
    ),
  },
});
