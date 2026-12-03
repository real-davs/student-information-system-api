// One record at a time, in order: later ones depend on earlier ones, and the audit log reads in order.
/* oxlint-disable no-await-in-loop */
import type { INestApplicationContext } from '@nestjs/common';
import { AuthenticationContext, PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { and, eq } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { User } from '../../users/entities/user.entity.js';
import { CoursesRepository } from '../../courses/courses.repository.js';
import { CurriculaRepository } from '../../curricula/curricula.repository.js';
import { CurriculumSubjectsRepository } from '../../curricula/subjects/curriculum-subjects.repository.js';
import { courses } from '../../database/schemas/catalog/course.js';
import { curricula } from '../../database/schemas/catalog/curriculum.js';
import { departments } from '../../database/schemas/catalog/department.js';
import { subjects } from '../../database/schemas/catalog/subject.js';
import { teachers } from '../../database/schemas/catalog/teacher.js';
import { terms } from '../../database/schemas/catalog/term.js';
import { sections } from '../../database/schemas/sections/section.js';
import { DepartmentsRepository } from '../../departments/departments.repository.js';
import { seedDepartments } from '../../departments/departments.seed.js';
import { dayOfWeek } from '../../lib/enums/day-of-week.js';
import { role, type RoleEnum } from '../../lib/enums/role.js';
import { subjectCategory } from '../../lib/enums/subject-category.js';
import { termKind } from '../../lib/enums/term-kind.js';
import { yearLevel } from '../../lib/enums/year-level.js';
import { defined } from '../../lib/utils.js';
import { RequirementsRepository } from '../../requirements/requirements.repository.js';
import { seedRequirements } from '../../requirements/requirements.seed.js';
import { SectionsRepository } from '../../sections/sections.repository.js';
import { SubjectsRepository } from '../../subjects/subjects.repository.js';
import { TeachersRepository } from '../../teachers/teachers.repository.js';
import { TermsRepository } from '../../terms/terms.repository.js';
import { UsersRepository } from '../../users/users.repository.js';
import {
  COURSE,
  DEMO_DEPARTMENT,
  DEMO_PASSWORD,
  demoEmail,
  demoRequisites,
  demoSubjects,
  SCHOOL_YEAR,
  TERM,
} from './demo-catalog.js';
import { seedDemoStudent } from './demo-student.js';

type Created = Record<string, string[]>;

/** The account, created with its email verified when it doesn't exist. An existing one is left as it is. */
export const ensureAccount = async (
  app: INestApplicationContext,
  { email, name, held }: { email: string; name: string; held: RoleEnum },
): Promise<{ user: User; created: boolean }> => {
  const users = app.get(UsersRepository);
  const existing = await users.findByEmail(email);
  if (existing) return { user: existing, created: false };

  const user = await users.create({
    name,
    email,
    passwordHash: await app.get(PasswordHasher).hash(DEMO_PASSWORD),
    emailVerifiedAt: new Date(),
    roles: [held],
  });
  return { user, created: true };
};

const seedLogins = async (app: INestApplicationContext): Promise<string[]> => {
  const created: string[] = [];
  for (const held of [role.Admin, role.Registrar, role.Student, role.Applicant]) {
    const name = `Demo ${held.charAt(0).toUpperCase()}${held.slice(1)}`;
    const account = await ensureAccount(app, { email: demoEmail(held), name, held });
    if (account.created) created.push(account.user.email);
  }
  return created;
};

/** The teacher's account comes with the teacher record. */
const seedTeacher = async (app: INestApplicationContext, database: Database) => {
  const users = app.get(UsersRepository);
  const email = demoEmail(role.Teacher);
  const account = await users.findByEmail(email);
  const [existing] = account
    ? await database.select().from(teachers).where(eq(teachers.userId, account.id))
    : [];

  let teacher = existing;
  if (!teacher) {
    const [department] = await database
      .select()
      .from(departments)
      .where(eq(departments.code, DEMO_DEPARTMENT));
    const { id } = await app.get(TeachersRepository).create({
      firstName: 'Demo',
      lastName: 'Teacher',
      email,
      departmentId: defined(department).id,
      employeeNumber: 'EMP-00001',
    });
    teacher = defined((await database.select().from(teachers).where(eq(teachers.id, id)))[0]);
  }

  // Also finishes a run that stopped before the password was set.
  const credentials = await users.findCredentials(email);
  if (credentials?.password === null) {
    await users.updatePasswordHash(
      credentials.user.id,
      await app.get(PasswordHasher).hash(DEMO_PASSWORD),
    );
    await users.markEmailVerified(credentials.user.id, email);
  }

  return { teacher, created: existing ? [] : ['EMP-00001'] };
};

const seedTerm = async (app: INestApplicationContext, database: Database) => {
  const repository = app.get(TermsRepository);
  const [existing] = await database
    .select()
    .from(terms)
    .where(and(eq(terms.schoolYear, SCHOOL_YEAR), eq(terms.term, TERM)));
  const term =
    existing ??
    (await repository.create({
      schoolYear: SCHOOL_YEAR,
      term: TERM,
      startsOn: '2026-08-03',
      endsOn: '2026-12-18',
    }));

  // A current term that someone already chose stays.
  const [current] = await database.select().from(terms).where(eq(terms.isCurrent, true));
  if (!current) await repository.setCurrent(term.id);

  return { term, created: existing ? [] : [`${SCHOOL_YEAR} ${TERM}`] };
};

const seedCourse = async (app: INestApplicationContext, database: Database) => {
  const [existing] = await database.select().from(courses).where(eq(courses.code, COURSE.code));
  if (existing) return { courseId: existing.id, created: [] };

  const [department] = await database
    .select()
    .from(departments)
    .where(eq(departments.code, DEMO_DEPARTMENT));
  const course = await app
    .get(CoursesRepository)
    .create({ ...COURSE, departmentId: defined(department).id });
  return { courseId: course.id, created: [course.code] };
};

const seedSubjects = async (app: INestApplicationContext, database: Database) => {
  const [department] = await database
    .select()
    .from(departments)
    .where(eq(departments.code, DEMO_DEPARTMENT));
  const ids = new Map<string, string>();
  const created: string[] = [];

  for (const {
    code,
    title,
    lectureUnits,
    laboratoryUnits,
    countsTowardLoad,
    category,
  } of demoSubjects) {
    const [existing] = await database.select().from(subjects).where(eq(subjects.code, code));
    if (existing) {
      ids.set(code, existing.id);
      continue;
    }
    const subject = await app.get(SubjectsRepository).create({
      // General education, PE and NSTP subjects are shared.
      departmentId: category === subjectCategory.Major ? defined(department).id : null,
      code,
      title,
      lectureUnits,
      laboratoryUnits,
      countsTowardLoad,
    });
    ids.set(code, subject.id);
    created.push(code);
  }
  return { ids, created };
};

/**
 * A published curriculum is left alone. An unpublished one, from a run that
 * stopped midway, is finished.
 */
const seedCurriculum = async (
  app: INestApplicationContext,
  database: Database,
  {
    courseId,
    subjectIds,
    registrar,
  }: { courseId: string; subjectIds: Map<string, string>; registrar: User },
): Promise<string[]> => {
  const repository = app.get(CurriculaRepository);
  const placements = app.get(CurriculumSubjectsRepository);
  const [existing] = await database
    .select()
    .from(curricula)
    .where(and(eq(curricula.courseId, courseId), eq(curricula.intakeSchoolYear, SCHOOL_YEAR)));
  if (existing?.status === 'published') return [];

  const { id, status } =
    existing ?? (await repository.create({ courseId, intakeSchoolYear: SCHOOL_YEAR }));

  if (status === 'draft') {
    const placed = new Map(
      defined(await placements.findAll(id)).map((placement) => [placement.subjectId, placement]),
    );
    const placementOf = (code: string) => defined(placed.get(defined(subjectIds.get(code))));

    for (const { code, yearLevel: year, term, category } of demoSubjects) {
      const subjectId = defined(subjectIds.get(code));
      if (placed.has(subjectId)) continue;
      const added = await placements.add(id, { subjectId, yearLevel: year, term, category });
      placed.set(subjectId, defined(added));
    }
    for (const [code, requiredCode, type] of demoRequisites) {
      const subject = placementOf(code);
      const requisiteId = placementOf(requiredCode).id;
      if (subject.requisites.some((requisite) => requisite.requisiteId === requisiteId)) continue;
      await placements.addRequisite(id, subject.id, { requisiteId, type });
    }
    await repository.propose(id, registrar.id);
  }
  await repository.publish(id, registrar.id);

  return [`${COURSE.code} ${SCHOOL_YEAR}`];
};

/**
 * Section A of each first-year, first-term subject, each on its own day so one
 * student can take them all. The demo teacher teaches the major subjects.
 */
const seedSections = async (
  app: INestApplicationContext,
  database: Database,
  {
    termId,
    teacherId,
    subjectIds,
  }: { termId: string; teacherId: string; subjectIds: Map<string, string> },
): Promise<string[]> => {
  const created: string[] = [];
  const offered = demoSubjects.filter(
    (subject) => subject.yearLevel === yearLevel.First && subject.term === termKind.First,
  );
  const days = Object.values(dayOfWeek);

  for (const [index, { code, category }] of offered.entries()) {
    const subjectId = defined(subjectIds.get(code));
    const [existing] = await database
      .select()
      .from(sections)
      .where(
        and(eq(sections.termId, termId), eq(sections.subjectId, subjectId), eq(sections.code, 'A')),
      );
    if (existing) continue;

    await app.get(SectionsRepository).create({
      termId,
      subjectId,
      teacherId: category === subjectCategory.Major ? teacherId : null,
      code: 'A',
      capacity: 40,
      schedules: [
        {
          dayOfWeek: defined(days[index]),
          startsAt: '08:00',
          endsAt: '11:00',
          room: `Room ${101 + index}`,
        },
      ],
    });
    created.push(`${code} A`);
  }
  return created;
};

/**
 * Sample academic data and one login per role. Safe to run twice: existing
 * records, soft-deleted ones included, stay as they are. It writes through the
 * repositories, so every record has its audit entry and no email is sent.
 * Returns what it created, by kind.
 */
export const seedDemoData = async (app: INestApplicationContext): Promise<Created> => {
  const database = app.get<Database>(getDrizzleToken());
  const logins = await seedLogins(app);
  const registrar = defined(await app.get(UsersRepository).findByEmail(demoEmail(role.Registrar)));

  return app
    .get<AuthenticationContext<User>>(AuthenticationContext)
    .run({ user: registrar }, async () => {
      const departmentCodes = await seedDepartments(app.get(DepartmentsRepository));
      const requirements = await seedRequirements(app.get(RequirementsRepository));
      const teacher = await seedTeacher(app, database);
      const term = await seedTerm(app, database);
      const course = await seedCourse(app, database);
      const subject = await seedSubjects(app, database);
      const curriculum = await seedCurriculum(app, database, {
        courseId: course.courseId,
        subjectIds: subject.ids,
        registrar,
      });
      const section = await seedSections(app, database, {
        termId: term.term.id,
        teacherId: teacher.teacher.id,
        subjectIds: subject.ids,
      });

      const student = await seedDemoStudent(app, database, {
        courseId: course.courseId,
        termId: term.term.id,
        registrar,
      });

      return {
        logins,
        departments: departmentCodes,
        requirements,
        teachers: teacher.created,
        terms: term.created,
        courses: course.created,
        subjects: subject.created,
        curricula: curriculum,
        sections: section,
        ...student,
      };
    });
};
