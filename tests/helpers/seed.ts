import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Database } from '../../src/database/database.js';
import type { ApplicationDocumentStatusEnum } from '../../src/lib/enums/application-document-status.js';
import type { ApplicationStatusEnum } from '../../src/lib/enums/application-status.js';
import type { CurriculumStatusEnum } from '../../src/lib/enums/curriculum-status.js';
import { applicants } from '../../src/database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../../src/database/schemas/applications/application-document.js';
import { applications } from '../../src/database/schemas/applications/application.js';
import { courses } from '../../src/database/schemas/catalog/course.js';
import { curriculumSubjects } from '../../src/database/schemas/catalog/curriculum-subject.js';
import { curricula } from '../../src/database/schemas/catalog/curriculum.js';
import { departments } from '../../src/database/schemas/catalog/department.js';
import { requirements } from '../../src/database/schemas/catalog/requirement.js';
import { subjects } from '../../src/database/schemas/catalog/subject.js';
import { teachers } from '../../src/database/schemas/catalog/teacher.js';
import { terms } from '../../src/database/schemas/catalog/term.js';
import { enrollments } from '../../src/database/schemas/enrollments/enrollment.js';
import { grades } from '../../src/database/schemas/enrollments/grade.js';
import { sections } from '../../src/database/schemas/sections/section.js';
import { studentCurricula } from '../../src/database/schemas/students/student-curriculum.js';
import { studentRequirements } from '../../src/database/schemas/students/student-requirement.js';
import { students } from '../../src/database/schemas/students/student.js';
import { users } from '../../src/database/schemas/users/user.js';
import {
  applicationDocumentType,
  type ApplicationDocumentTypeEnum,
} from '../../src/lib/enums/application-document-type.js';
import { defined } from '../../src/lib/utils.js';

/** Rows that records need before they can exist. Each returns the new id. */
export const seedUser = async (database: Database) => {
  const id = randomUUID();
  await database.insert(users).values({
    id,
    name: 'Seed',
    email: `${id}@example.com`,
    password: 'hashed',
  });
  return id;
};

export const seedApplicant = async (database: Database, userId?: string) => {
  const id = randomUUID();
  await database.insert(applicants).values({
    id,
    userId: userId ?? (await seedUser(database)),
    firstName: 'Maria',
    lastName: 'Dela Cruz',
    gender: 'female',
    birthDate: '2008-03-14',
    civilStatus: 'single',
    email: `${id}@example.com`,
    contactNumber: '09123456789',
  });
  return id;
};

/** For a new course or `courseId`, created by the applicant's own account. */
export const seedApplication = async (
  database: Database,
  applicantId: string,
  {
    status = 'draft',
    intakeSchoolYear = 2027,
    courseId,
  }: { status?: ApplicationStatusEnum; intakeSchoolYear?: number; courseId?: string } = {},
) => {
  const id = randomUUID();
  const [applicant] = await database
    .select({ userId: applicants.userId })
    .from(applicants)
    .where(eq(applicants.id, applicantId));
  const submittedAt = status === 'draft' ? null : new Date();
  await database.insert(applications).values({
    id,
    applicantId,
    courseId: courseId ?? (await seedCourse(database)),
    intakeSchoolYear,
    status,
    createdBy: defined(applicant).userId,
    submittedAt,
    consentGivenAt: submittedAt,
  });
  return id;
};

/** One document of each required type, verified unless said otherwise. */
export const seedDocuments = async (
  database: Database,
  applicationId: string,
  statuses: Partial<Record<ApplicationDocumentTypeEnum, ApplicationDocumentStatusEnum | null>> = {},
) => {
  const [application] = await database
    .select({ createdBy: applications.createdBy })
    .from(applications)
    .where(eq(applications.id, applicationId));
  const uploadedBy = defined(application).createdBy;
  const wanted = {
    identification: 'verified',
    transcript: 'verified',
    photo: 'verified',
    other: null,
    ...statuses,
  } as const;
  for (const type of Object.values(applicationDocumentType)) {
    const status = wanted[type];
    if (!status) continue;
    await database.insert(applicationDocuments).values({
      applicationId,
      type,
      status,
      originalName: `${type}.pdf`,
      path: `${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy,
      uploadedAt: new Date('2026-11-01T08:00:00.000Z'),
      createdAt: new Date('2026-11-01T08:00:00.000Z'),
    });
  }
};

/** A department with a unique code. */
export const seedDepartment = async (database: Database) => {
  const id = randomUUID();
  await database.insert(departments).values({ id, code: `D-${id}`, name: `Department ${id}` });
  return id;
};

/** A course in a new department, or in `departmentId`. */
export const seedCourse = async (
  database: Database,
  { departmentId, deactivated = false }: { departmentId?: string; deactivated?: boolean } = {},
) => {
  const id = randomUUID();
  await database.insert(courses).values({
    id,
    departmentId: departmentId ?? (await seedDepartment(database)),
    code: `C-${id}`,
    name: `Course ${id}`,
    deactivatedAt: deactivated ? new Date() : null,
  });
  return id;
};

/** A shared 3-unit lecture subject; `code` defaults to a unique one. */
export const seedSubject = async (
  database: Database,
  { code, deactivated = false }: { code?: string; deactivated?: boolean } = {},
) => {
  const id = randomUUID();
  await database.insert(subjects).values({
    id,
    code: code ?? `S-${id}`,
    title: `Subject ${code ?? id}`,
    lectureUnits: 3,
    laboratoryUnits: 0,
    units: 3,
    deactivatedAt: deactivated ? new Date() : null,
  });
  return id;
};

/**
 * A regular-faculty teacher in a new department or `departmentId`, with a new
 * account or `userId`'s.
 */
export const seedTeacher = async (
  database: Database,
  { departmentId, userId: existing }: { departmentId?: string; userId?: string } = {},
) => {
  const id = randomUUID();
  const userId = existing ?? (await seedUser(database));
  await database.insert(teachers).values({
    id,
    userId,
    firstName: 'Seed',
    lastName: 'Teacher',
    departmentId: departmentId ?? (await seedDepartment(database)),
    employeeNumber: `E-${id}`,
  });
  return { id, userId };
};

/** A curriculum for `courseId` and intake year, published unless `status` says otherwise. */
export const seedCurriculum = async (
  database: Database,
  courseId: string,
  {
    intakeSchoolYear = 2027,
    status = 'published',
  }: { intakeSchoolYear?: number; status?: CurriculumStatusEnum } = {},
) => {
  const id = randomUUID();
  await database.insert(curricula).values({
    id,
    courseId,
    intakeSchoolYear,
    status,
    publishedAt: status === 'published' ? new Date() : null,
  });
  return id;
};

/** The first term of `schoolYear`. */
export const seedTerm = async (database: Database, schoolYear = 2027) => {
  const id = randomUUID();
  await database.insert(terms).values({
    id,
    schoolYear,
    term: 'first',
    startsOn: `${schoolYear}-08-09`,
    endsOn: `${schoolYear}-12-17`,
  });
  return id;
};

/** Section A of a new subject in `termId`, with no teacher and no meetings. */
export const seedSection = async (database: Database, termId: string) => {
  const id = randomUUID();
  await database.insert(sections).values({
    id,
    termId,
    subjectId: await seedSubject(database),
    code: 'A',
    capacity: 40,
  });
  return id;
};

/** An active student in a new course, with a new account and applicant profile. */
export const seedStudent = async (database: Database) => {
  const id = randomUUID();
  const userId = await seedUser(database);
  await database.insert(students).values({
    id,
    userId,
    applicantId: await seedApplicant(database, userId),
    studentNumber: `N-${id}`,
    courseId: await seedCourse(database),
    admissionSchoolYear: 2027,
  });
  return { id, userId };
};

/** An active, required catalog item, named after its code. */
export const seedRequirement = async (
  database: Database,
  code: string,
  overrides: Partial<typeof requirements.$inferInsert> = {},
) => {
  const id = randomUUID();
  await database.insert(requirements).values({ id, code, name: `Name of ${code}`, ...overrides });
  return id;
};

export const seedStudentRequirement = async (
  database: Database,
  studentId: string,
  requirementId: string,
  status: (typeof studentRequirements.$inferInsert)['status'] = 'pending',
) => {
  const id = randomUUID();
  await database.insert(studentRequirements).values({ id, studentId, requirementId, status });
  return id;
};

/** Makes `curriculumId` the student's current one. */
export const seedStudentCurriculum = (
  database: Database,
  studentId: string,
  curriculumId: string,
) => database.insert(studentCurricula).values({ studentId, curriculumId, isCurrent: true });

/** Places the subject in the first year and term, unless `overrides` says otherwise. */
export const seedCurriculumSubject = async (
  database: Database,
  curriculumId: string,
  subjectId: string,
  overrides: Partial<typeof curriculumSubjects.$inferInsert> = {},
) => {
  const id = randomUUID();
  await database.insert(curriculumSubjects).values({
    id,
    curriculumId,
    subjectId,
    yearLevel: 'first',
    term: 'first',
    category: 'major',
    ...overrides,
  });
  return id;
};

/** A seat in the section, in its term, with no checks. */
export const seedEnrollment = async (
  database: Database,
  studentId: string,
  sectionId: string,
  status: 'enrolled' | 'dropped' = 'enrolled',
) => {
  const id = randomUUID();
  const [section] = await database
    .select({ termId: sections.termId })
    .from(sections)
    .where(eq(sections.id, sectionId));
  await database.insert(enrollments).values({
    id,
    studentId,
    sectionId,
    termId: defined(section).termId,
    status,
    droppedAt: status === 'dropped' ? new Date() : null,
    enrolledBy: await seedUser(database),
    reason: 'Seeded.',
  });
  return id;
};

export const seedGrade = async (
  database: Database,
  enrollmentId: string,
  remarks: 'passed' | 'failed' | 'incomplete',
) => {
  const grade = { passed: '1.50', failed: '5.00', incomplete: null }[remarks];
  await database
    .insert(grades)
    .values({ enrollmentId, grade, remarks, encodedBy: await seedUser(database) });
};
