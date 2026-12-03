import { eq } from 'drizzle-orm';
import z from 'zod';
import { loadOverrides } from '../../database/schemas/enrollments/load-override.js';
import { defineList, filterBy } from '../../lib/list-query.js';
import { can } from '../../lib/permissions.js';

export type LoadOverrideInclude = 'student' | 'term';

/** `GET /load-overrides`. */
export const loadOverridesList = defineList<LoadOverrideInclude>({
  sort: {
    unitLimit: loadOverrides.unitLimit,
    createdAt: loadOverrides.createdAt,
  },
  defaultSort: '-createdAt',
  tiebreaker: loadOverrides.id,
  filter: {
    studentId: filterBy(z.uuid(), (id) => eq(loadOverrides.studentId, id)),
    termId: filterBy(z.uuid(), (id) => eq(loadOverrides.termId, id)),
  },
  include: {
    student: (caller) => can(caller, 'students.view'),
    term: (caller) => can(caller, 'terms.view'),
  },
});
