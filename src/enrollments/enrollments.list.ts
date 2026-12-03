import { eq } from 'drizzle-orm';
import z from 'zod';
import { enrollments } from '../database/schemas/enrollments/enrollment.js';
import { enrollmentStatus } from '../lib/enums/enrollment-status.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

export type EnrollmentInclude = 'student' | 'section' | 'term';

/** `GET /enrollments`. */
export const enrollmentsList = defineList<EnrollmentInclude>({
  sort: {
    createdAt: enrollments.createdAt,
    droppedAt: enrollments.droppedAt,
  },
  defaultSort: '-createdAt',
  tiebreaker: enrollments.id,
  filter: {
    studentId: filterBy(z.uuid(), (id) => eq(enrollments.studentId, id)),
    sectionId: filterBy(z.uuid(), (id) => eq(enrollments.sectionId, id)),
    termId: filterBy(z.uuid(), (id) => eq(enrollments.termId, id)),
    status: filterBy(z.enum(enrollmentStatus), (status) => eq(enrollments.status, status)),
  },
  include: {
    student: (caller) => can(caller, 'students.view'),
    section: (caller) => can(caller, 'sections.view'),
    term: (caller) => can(caller, 'terms.view'),
  },
});
