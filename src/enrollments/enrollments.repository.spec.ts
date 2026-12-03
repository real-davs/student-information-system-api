import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import type { RoleEnum } from '../lib/enums/role.js';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, everything, listQuery } from '../../tests/helpers/list.js';
import {
  seedCourse,
  seedCurriculum,
  seedCurriculumSubject,
  seedEnrollment,
  seedGrade,
  seedRequirement,
  seedSection,
  seedStudent,
  seedStudentCurriculum,
  seedTeacher,
  seedTerm,
  seedUser,
} from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { curriculumRequisites } from '../database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../database/schemas/catalog/curriculum-subject.js';
import { requirements } from '../database/schemas/catalog/requirement.js';
import { subjects } from '../database/schemas/catalog/subject.js';
import { terms } from '../database/schemas/catalog/term.js';
import { loadOverrides } from '../database/schemas/enrollments/load-override.js';
import { sectionSchedules } from '../database/schemas/sections/section-schedule.js';
import { sections } from '../database/schemas/sections/section.js';
import { students } from '../database/schemas/students/student.js';
import { users } from '../database/schemas/users/user.js';
import { defined } from '../lib/utils.js';
import { EnrollmentsRepository } from './enrollments.repository.js';
import { EnrollmentsService } from './enrollments.service.js';
import { hasEnrolledStudent } from './has-enrolled-student.js';

describe('EnrollmentsRepository', () => {
  const { audit } = auditing();
  const version = '2026-1';
  const missingId = '00000000-0000-4000-8000-000000000000';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let database: typeof testDatabase.database;
  let repository: EnrollmentsRepository;
  let termId: string;
  let curriculumId: string;
  let student: { id: string; userId: string };
  let enrolledBy: string;

  const newStudent = async () => {
    const created = await seedStudent(database);
    await database.update(students).set({ consentVersion: version }).where(eq(students.id, created.id));
    await seedStudentCurriculum(database, created.id, curriculumId);
    return created;
  };

  type Placement = Partial<typeof curriculumSubjects.$inferInsert>;
  type Meeting = Pick<typeof sectionSchedules.$inferInsert, 'dayOfWeek' | 'startsAt' | 'endsAt'>;

  /** A section of a new subject, first year and first term unless `placement` says otherwise. */
  const offer = async ({
    subject = {},
    placement = {},
    meets,
    capacity = 40,
    inTerm = termId,
  }: {
    subject?: Partial<typeof subjects.$inferInsert>;
    placement?: Placement | null;
    meets?: Meeting;
    capacity?: number;
    inTerm?: string;
  } = {}) => {
    const id = await seedSection(database, inTerm);
    const row = defined((await database.update(sections).set({ capacity }).where(eq(sections.id, id)).returning())[0]);
    await database
      .update(subjects)
      .set({ title: 'Offered', ...subject })
      .where(eq(subjects.id, row.subjectId));
    const placementId = placement && (await seedCurriculumSubject(database, curriculumId, row.subjectId, placement));
    if (meets) await database.insert(sectionSchedules).values({ sectionId: id, room: '1', ...meets });
    return { id, subjectId: row.subjectId, placementId: placementId ?? '' };
  };
  const enroll = (section: { id: string }, studentId = student.id, reason = 'Regular load.') =>
    repository.enroll({ studentId, sectionId: section.id, reason, enrolledBy });
  const requires = (from: { placementId: string }, to: { placementId: string }, type: 'prerequisite' | 'corequisite') =>
    database
      .insert(curriculumRequisites)
      .values({ curriculumSubjectId: from.placementId, requisiteId: to.placementId, type });
  /** A grade in the subject, from the term before. */
  const graded = async (subjectId: string, remarks: 'passed' | 'failed' | 'incomplete') => {
    const termBefore = await seedTerm(database, 2020 + attempts++);
    const id = await seedSection(database, termBefore);
    await database.update(sections).set({ subjectId }).where(eq(sections.id, id));
    await seedGrade(database, await seedEnrollment(database, student.id, id), remarks);
    return id;
  };
  let attempts = 0;
  const ruled = (rule: string, context: Record<string, unknown> = {}): Error =>
    expect.objectContaining({
      rule,
      response: expect.objectContaining(context) as unknown,
    }) as Error;
  const invalid = (path: string): Error =>
    expect.objectContaining({
      response: expect.objectContaining({
        errors: [expect.objectContaining({ path }) as unknown],
      }) as unknown,
    }) as Error;
  const entries = async () => (await auditEntries(database)).filter((entry) => entry.subjectType === 'enrollment');

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    ({ database } = testDatabase);
    repository = new EnrollmentsRepository(
      database,
      audit,
      new ConfigService({ app: { privacyNoticeVersion: version } }),
    );
  });

  beforeEach(async () => {
    await testDatabase.clear();
    attempts = 0;
    termId = await seedTerm(database);
    curriculumId = await seedCurriculum(database, await seedCourse(database));
    student = await newStudent();
    enrolledBy = await seedUser(database);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('seats the student, and logs it with the reason', async () => {
    const section = await offer({ subject: { code: 'CS 101' } });
    const created = await enroll(section);

    expect(created).toMatchObject({
      studentId: student.id,
      sectionId: section.id,
      termId,
      status: 'enrolled',
      droppedAt: null,
      studentName: 'Seed',
      sectionCode: 'A',
      subjectCode: 'CS 101',
      enrolledBy,
      reason: 'Regular load.',
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    expect(await entries()).toMatchObject([
      { event: 'enrolled', subjectId: created.id, properties: { reason: 'Regular load.' } },
    ]);
  });

  it('refuses a missing student, and a missing or deleted section', async () => {
    const section = await offer();
    await expect(enroll(section, missingId)).rejects.toThrow(invalid('studentId'));
    await expect(enroll({ id: missingId })).rejects.toThrow(invalid('sectionId'));
    await database.update(sections).set({ deletedAt: new Date() }).where(eq(sections.id, section.id));
    await expect(enroll(section)).rejects.toThrow(invalid('sectionId'));
  });

  describe('guards', () => {
    it.each(['inactive', 'graduated'] as const)('refuses an %s student', async (status) => {
      await database.update(students).set({ status }).where(eq(students.id, student.id));
      await expect(enroll(await offer())).rejects.toThrow(ruled('record-deactivated'));
    });

    it('refuses a deactivated account', async () => {
      await database.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, student.userId));
      await expect(enroll(await offer())).rejects.toThrow(ruled('record-deactivated'));
    });

    it('refuses a second seat in the subject that term', async () => {
      const first = await offer();
      const { id } = await enroll(first);
      const other = await seedSection(database, termId);
      await database.update(sections).set({ subjectId: first.subjectId, code: 'B' }).where(eq(sections.id, other));

      const refused = ruled('already-enrolled', { enrollmentId: id });
      await expect(enroll(first)).rejects.toThrow(refused);
      await expect(enroll({ id: other })).rejects.toThrow(refused);
    });
  });

  describe('checks', () => {
    it('1. needs clearance, before anything later', async () => {
      const section = await offer({ capacity: 1 });
      await enroll(section, (await newStudent()).id);
      await seedRequirement(database, 'FORM_138');

      await expect(enroll(section)).rejects.toThrow(ruled('not-cleared', { missing: ['requirement:FORM_138'] }));
    });

    it('2. needs the subject in the current curriculum, in this term', async () => {
      await expect(enroll(await offer({ placement: null }))).rejects.toThrow(ruled('not-in-curriculum'));
      await expect(enroll(await offer({ placement: { term: 'second' } }))).rejects.toThrow(ruled('not-in-curriculum'));
    });

    it('2. accepts another year level', async () => {
      await offer();
      await expect(enroll(await offer({ placement: { yearLevel: 'second' } }))).resolves.toBeDefined();
    });

    it('3. needs prerequisites passed', async () => {
      const basic = await offer({ subject: { code: 'CS 101' } });
      const advanced = await offer();
      await requires(advanced, basic, 'prerequisite');
      const refused = ruled('prerequisite-not-met', { missing: ['CS 101'] });

      await expect(enroll(advanced)).rejects.toThrow(refused);
      await graded(basic.subjectId, 'failed');
      await graded(basic.subjectId, 'incomplete');
      await expect(enroll(advanced)).rejects.toThrow(refused);
      // A section deleted since still counts.
      const passedIn = await graded(basic.subjectId, 'passed');
      await database.update(sections).set({ deletedAt: new Date() }).where(eq(sections.id, passedIn));
      await expect(enroll(advanced)).resolves.toBeDefined();
    });

    it('3. does not accept a prerequisite taken in the same term', async () => {
      const basic = await offer();
      const advanced = await offer();
      await requires(advanced, basic, 'prerequisite');
      await enroll(basic);
      await expect(enroll(advanced)).rejects.toThrow(ruled('prerequisite-not-met'));
    });

    it('4. needs corequisites enrolled first', async () => {
      const lecture = await offer();
      const laboratory = await offer({ subject: { code: 'CS 101L' } });
      await requires(lecture, laboratory, 'corequisite');

      await expect(enroll(lecture)).rejects.toThrow(ruled('corequisite-not-met', { missing: ['CS 101L'] }));
      await enroll(laboratory);
      await expect(enroll(lecture)).resolves.toBeDefined();
    });

    it('4. accepts a corequisite already passed', async () => {
      const lecture = await offer();
      const laboratory = await offer();
      await requires(lecture, laboratory, 'corequisite');
      await graded(laboratory.subjectId, 'passed');
      await expect(enroll(lecture)).resolves.toBeDefined();
    });

    const at = (startsAt: string, endsAt: string, dayOfWeek: Meeting['dayOfWeek'] = 'tuesday') => ({
      dayOfWeek,
      startsAt,
      endsAt,
    });

    it('5. refuses overlapping meetings, and allows back-to-back ones', async () => {
      const morning = await offer({ subject: { code: 'MATH 1' }, meets: at('08:00', '09:30') });
      await enroll(morning);

      await expect(enroll(await offer({ meets: at('09:00', '10:00') }))).rejects.toThrow(
        ruled('schedule-conflict', {
          conflicts: [{ sectionId: morning.id, sectionCode: 'A', subjectCode: 'MATH 1' }],
        }),
      );
      await expect(enroll(await offer({ meets: at('09:30', '11:00') }))).resolves.toBeDefined();
      await expect(enroll(await offer({ meets: at('08:00', '09:30', 'friday') }))).resolves.toBeDefined();
    });

    it('5. ignores dropped sections and other terms', async () => {
      const meets = at('08:00', '09:00');
      await seedEnrollment(database, student.id, (await offer({ meets })).id, 'dropped');
      const before = await offer({ meets, inTerm: await seedTerm(database, 2026) });
      await seedEnrollment(database, student.id, before.id);
      await expect(enroll(await offer({ meets }))).resolves.toBeDefined();
    });

    it('6. refuses when full, until a drop frees the last seat', async () => {
      const section = await offer({ capacity: 1 });
      const taken = await enroll(section, (await newStudent()).id);

      await expect(enroll(section)).rejects.toThrow(ruled('section-full', { capacity: 1 }));
      await repository.drop(taken.id, 'Shifted.');
      await expect(enroll(section)).resolves.toBeDefined();
    });

    it('7. holds the student to the prescribed load, without non-counting subjects', async () => {
      const prescribed = [await offer(), await offer()];
      await offer({ subject: { countsTowardLoad: false } });
      for (const section of prescribed) {
        // oxlint-disable-next-line no-await-in-loop
        await enroll(section);
      }
      const placement = { yearLevel: 'second' as const };

      await expect(enroll(await offer({ placement }))).rejects.toThrow(
        ruled('unit-limit-exceeded', { limit: 6, units: 9 }),
      );
      await expect(enroll(await offer({ placement, subject: { countsTowardLoad: false } }))).resolves.toBeDefined();
    });

    it('7. has a limit of 0 with nothing prescribed, until a load override', async () => {
      const section = await offer({ placement: { yearLevel: 'second' } });
      await expect(enroll(section)).rejects.toThrow(ruled('unit-limit-exceeded', { limit: 0, units: 3 }));
      await database
        .insert(loadOverrides)
        .values({ studentId: student.id, termId, unitLimit: 3, reason: 'Irregular.', approvedBy: enrolledBy });
      await expect(enroll(section)).resolves.toBeDefined();
    });

    it("7. uses the term's own limit", async () => {
      await database.update(terms).set({ defaultUnitLimit: 3 }).where(eq(terms.id, termId));
      await enroll(await offer());
      await expect(enroll(await offer())).rejects.toThrow(ruled('unit-limit-exceeded', { limit: 3, units: 6 }));
    });
  });

  describe('dropping', () => {
    it('keeps the row, and enrolling again brings it back after every check', async () => {
      const section = await offer();
      const { id } = await enroll(section);
      const dropped = await repository.drop(id, 'Transferred.');
      expect(dropped).toMatchObject({
        id,
        status: 'dropped',
        droppedAt: expect.any(String) as unknown,
        reason: 'Transferred.',
      });
      await expect(repository.drop(id, 'Again.')).rejects.toThrow(ruled('already-dropped'));

      await seedRequirement(database, 'FORM_138');
      await expect(enroll(section)).rejects.toThrow(ruled('not-cleared'));
      await database.update(requirements).set({ deactivatedAt: new Date() });

      await expect(enroll(section, student.id, 'Back.')).resolves.toMatchObject({
        id,
        status: 'enrolled',
        droppedAt: null,
        reason: 'Back.',
      });
      expect((await entries()).map(({ event, properties }) => [event, properties?.['reason']])).toEqual([
        ['enrolled', 'Regular load.'],
        ['dropped', 'Transferred.'],
        ['re-enrolled', 'Back.'],
      ]);
    });

    it('is refused while grades are submitted', async () => {
      const section = await offer();
      const { id } = await enroll(section);
      await database.update(sections).set({ gradesSubmittedAt: new Date() }).where(eq(sections.id, section.id));
      await expect(repository.drop(id, 'Late.')).rejects.toThrow(ruled('grades-locked'));
    });

    it('finds nothing for a missing enrollment', async () => {
      await expect(repository.drop(missingId, 'None.')).resolves.toBeNull();
    });
  });

  describe('reading', () => {
    it('loads the includes', async () => {
      const section = await offer({ meets: { dayOfWeek: 'monday', startsAt: '08:00', endsAt: '09:00' } });
      const { id } = await enroll(section);
      const include = new Set(['student', 'section', 'term'] as const);
      const loaded = {
        student: { id: student.id, currentCurriculumId: curriculumId },
        section: { id: section.id, schedules: [{ startsAt: '08:00' }] },
        term: { id: termId },
      };
      await expect(repository.findById(id, include)).resolves.toMatchObject(loaded);
      await expect(repository.findAll({ ...everything(), include })).resolves.toMatchObject({
        data: [loaded],
      });
    });

    it("scopes students to their own and teachers to their sections' enrolled students", async () => {
      const service = new EnrollmentsService(repository);
      const teacher = await seedTeacher(database);
      const taught = await offer();
      const other = await offer();
      await database.update(sections).set({ teacherId: teacher.id }).where(eq(sections.id, taught.id));
      const classmate = await newStudent();
      const gone = await newStudent();
      const mine = await seedEnrollment(database, student.id, taught.id);
      const mineDropped = await seedEnrollment(database, student.id, other.id, 'dropped');
      const theirs = await seedEnrollment(database, classmate.id, taught.id);
      const elsewhere = await seedEnrollment(database, classmate.id, other.id);
      const left = await seedEnrollment(database, gone.id, taught.id, 'dropped');
      const as = (id: string, ...roles: RoleEnum[]) => ({ ...caller(...roles), id });
      const seen = async (who: ReturnType<typeof as>) => {
        const page = await service.findAll(listQuery(), who);
        expect(page.meta.total).toBe(page.data.length);
        return page.data.map(({ id }) => id).toSorted();
      };
      const ids = (...all: string[]) => all.toSorted();

      await expect(seen(as(enrolledBy, 'registrar'))).resolves.toEqual(ids(mine, mineDropped, theirs, elsewhere, left));
      await expect(seen(as(student.userId, 'student'))).resolves.toEqual(ids(mine, mineDropped));
      await expect(seen(as(teacher.userId, 'teacher'))).resolves.toEqual(ids(mine, theirs));
      // A former student or teacher keeps no access, and another role's doesn't carry over.
      await expect(seen(as(student.userId, 'teacher'))).resolves.toEqual([]);
      await expect(seen(as(teacher.userId, 'student'))).resolves.toEqual([]);
      await expect(seen(as(student.userId))).resolves.toEqual([]);

      // Someone who is both reads both.
      await seedTeacher(database, { userId: student.userId }).then(({ id }) =>
        database.update(sections).set({ teacherId: id }).where(eq(sections.id, other.id)),
      );
      await expect(seen(as(student.userId, 'student', 'teacher'))).resolves.toEqual(ids(mine, mineDropped, elsewhere));

      await expect(service.findOne(theirs, { include: [] }, as(student.userId, 'student'))).rejects.toThrow(
        'Enrollment not found',
      );
      const own = await service.findOne(mine, { include: [] }, as(student.userId, 'student'));
      expect(own).not.toHaveProperty('reason');
      expect(own).not.toHaveProperty('enrolledBy');

      await database.update(sections).set({ deletedAt: new Date() }).where(eq(sections.id, taught.id));
      await expect(seen(as(teacher.userId, 'teacher'))).resolves.toEqual([]);
    });
  });

  it('hasEnrolledStudent: only a student enrolled in that section', async () => {
    const section = await offer();
    const other = await offer();
    const enrollment = await enroll(section);
    const held = (id: string, userId: string) => hasEnrolledStudent(database, { id }, userId);

    await expect(held(section.id, student.userId)).resolves.toBe(true);
    await expect(held(other.id, student.userId)).resolves.toBe(false);
    await expect(held(section.id, enrolledBy)).resolves.toBe(false);
    await repository.drop(enrollment.id, 'Left.');
    await expect(held(section.id, student.userId)).resolves.toBe(false);
  });
});
