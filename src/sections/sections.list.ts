import { eq, sql } from 'drizzle-orm';
import z from 'zod';
import { sections } from '../database/schemas/sections/section.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

export type SectionInclude = 'term' | 'subject' | 'teacher';

/** `GET /sections`. */
export const sectionsList = defineList<SectionInclude>({
  sort: {
    code: sections.code,
    capacity: sections.capacity,
    createdAt: sections.createdAt,
  },
  defaultSort: 'code',
  tiebreaker: sections.id,
  filter: {
    termId: filterBy(z.uuid(), (id) => eq(sections.termId, id)),
    subjectId: filterBy(z.uuid(), (id) => eq(sections.subjectId, id)),
    teacherId: filterBy(z.uuid(), (id) => eq(sections.teacherId, id)),
    // Case-insensitive.
    code: filterBy(
      z.string().trim().min(1),
      (code) => sql`lower(${sections.code}) = lower(${code})`,
    ),
  },
  include: {
    term: (caller) => can(caller, 'terms.view'),
    subject: (caller) => can(caller, 'subjects.view'),
    teacher: (caller) => can(caller, 'teachers.view'),
  },
  trashed: { table: sections, allowed: (caller) => can(caller, 'sections.restore') },
});
