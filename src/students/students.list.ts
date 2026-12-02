import { eq, sql } from 'drizzle-orm';
import z from 'zod';
import { students } from '../database/schemas/students/student.js';
import { users } from '../database/schemas/users/user.js';
import { studentStatus } from '../lib/enums/student-status.js';
import { yearLevel } from '../lib/enums/year-level.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';

export type StudentInclude = 'course';

/** `GET /students`. The repository joins each student's account, for the name and email. */
export const studentsList = defineList<StudentInclude>({
  sort: {
    studentNumber: students.studentNumber,
    admissionSchoolYear: students.admissionSchoolYear,
    createdAt: students.createdAt,
  },
  defaultSort: 'studentNumber',
  tiebreaker: students.id,
  filter: {
    // Partial and case-insensitive. strpos() needs no escaping, unlike LIKE.
    studentNumber: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${students.studentNumber}), lower(${part})) > 0`,
    ),
    courseId: filterBy(z.uuid(), (id) => eq(students.courseId, id)),
    yearLevel: filterBy(z.enum(yearLevel), (level) => eq(students.yearLevel, level)),
    status: filterBy(z.enum(studentStatus), (held) => eq(students.status, held)),
    admissionSchoolYear: filterBy(z.coerce.number().pipe(z.int().min(2000).max(2100)), (year) =>
      eq(students.admissionSchoolYear, year),
    ),
    // The account's full name, so a first or last name matches. Partial and case-insensitive.
    name: filterBy(
      z.string().trim().min(1),
      (part) => sql`strpos(lower(${users.name}), lower(${part})) > 0`,
    ),
  },
  include: {
    course: (caller) => can(caller, 'courses.view'),
  },
});
