import { ConfigService } from '@nestjs/config';
import { asc, eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { seedApplicant, seedCourse, seedCurriculum } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { studentCurricula } from '../database/schemas/students/student-curriculum.js';
import { studentNumberCounters } from '../database/schemas/students/student-number-counter.js';
import { students } from '../database/schemas/students/student.js';
import { users } from '../database/schemas/users/user.js';
import { defined } from '../lib/utils.js';
import { formatStudentNumber, nextStudentNumber } from './student-number.js';
import { studentsList } from './students.list.js';
import { insertStudent, StudentsRepository } from './students.repository.js';

describe('StudentsRepository', () => {
  const { audit, asUser } = auditing();
  const version = '2026-1';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: StudentsRepository;
  let courseId: string;
  let curriculumId: string;

  const missingId = '00000000-0000-4000-8000-000000000000';

  /** An admitted student, as the admitting decision creates one. */
  const admit = async ({
    admissionSchoolYear = 2027,
    course = courseId,
    curriculum = curriculumId,
    name = 'Maria Dela Cruz',
  }: { admissionSchoolYear?: number; course?: string; curriculum?: string; name?: string } = {}) => {
    const applicantId = await seedApplicant(testDatabase.database);
    const { userId } = defined(
      (
        await testDatabase.database
          .select({ userId: applicants.userId })
          .from(applicants)
          .where(eq(applicants.id, applicantId))
      )[0],
    );
    await testDatabase.database.update(users).set({ name }).where(eq(users.id, userId));

    return testDatabase.database.transaction((tx) =>
      insertStudent(tx, audit, {
        userId,
        applicantId,
        courseId: course,
        admissionSchoolYear,
        curriculumId: curriculum,
        assignedBy: null,
      }),
    );
  };

  const history = (studentId: string) =>
    testDatabase.database
      .select()
      .from(studentCurricula)
      .where(eq(studentCurricula.studentId, studentId))
      .orderBy(asc(studentCurricula.createdAt));

  const registrar = caller('registrar');
  const numbers = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(studentsList.window(studentsList.schema.parse(raw), registrar)))).map(
      (student) => student.studentNumber,
    );

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new StudentsRepository(
      testDatabase.database,
      audit,
      new ConfigService({ app: { privacyNoticeVersion: version } }),
    );
  });

  beforeEach(async () => {
    await testDatabase.clear();
    courseId = await seedCourse(testDatabase.database);
    curriculumId = await seedCurriculum(testDatabase.database, courseId);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  describe('student numbers', () => {
    it('formats the intake school year and five digits', () => {
      expect(formatStudentNumber(2026, 1)).toBe('2026-00001');
      expect(formatStudentNumber(2027, 12_345)).toBe('2027-12345');
    });

    it('counts up within a school year and restarts at 00001 for the next', async () => {
      const first = await admit();
      const second = await admit();
      const nextYear = await admit({ admissionSchoolYear: 2028 });

      expect([first.studentNumber, second.studentNumber, nextYear.studentNumber]).toEqual([
        '2027-00001',
        '2027-00002',
        '2028-00001',
      ]);
    });

    it("gives the number back when the admission's transaction fails", async () => {
      await admit();

      await expect(
        testDatabase.database.transaction(async (tx) => {
          await nextStudentNumber(tx, 2027);
          throw new Error('No published curriculum');
        }),
      ).rejects.toThrow('No published curriculum');

      expect((await admit()).studentNumber).toBe('2027-00002');
    });

    it('refuses to run outside a transaction', async () => {
      // The type already demands a transaction; this checks the runtime guard behind it.
      // @ts-expect-error A database, not a transaction.
      await expect(nextStudentNumber(testDatabase.database, 2027)).rejects.toThrow(/transaction/);
      await expect(testDatabase.database.select().from(studentNumberCounters)).resolves.toEqual([]);
    });
  });

  it('creates the student at first year, active, with the first curriculum and no reason', async () => {
    const row = await admit();

    await expect(repository.findById(row.id)).resolves.toEqual({
      id: row.id,
      userId: row.userId,
      applicantId: row.applicantId,
      studentNumber: '2027-00001',
      name: 'Maria Dela Cruz',
      email: expect.any(String) as unknown,
      courseId,
      admissionSchoolYear: 2027,
      yearLevel: 'first',
      status: 'active',
      consentGivenAt: null,
      consentVersion: null,
      hasCurrentConsent: false,
      currentCurriculumId: curriculumId,
    });
    await expect(repository.findByUserId(row.userId)).resolves.toMatchObject({ id: row.id });
    expect(await history(row.id)).toMatchObject([{ curriculumId, isCurrent: true, reason: null }]);
    await expect(repository.findById(missingId)).resolves.toBeNull();
  });

  it('updates the year level and status', async () => {
    const { id } = await admit();

    await expect(repository.update({ id, yearLevel: 'second' })).resolves.toMatchObject({
      yearLevel: 'second',
      status: 'active',
    });
    await expect(repository.update({ id, status: 'inactive' })).resolves.toMatchObject({
      yearLevel: 'second',
      status: 'inactive',
    });
    await expect(repository.update({ id: missingId, status: 'active' })).resolves.toBeNull();
  });

  describe('changeCurriculum', () => {
    it('keeps the history, with exactly one current row', async () => {
      const { id, userId: registrarId } = await admit();
      const revised = await seedCurriculum(testDatabase.database, courseId, {
        intakeSchoolYear: 2028,
      });

      const changed = await repository.changeCurriculum({
        id,
        curriculumId: revised,
        reason: 'Shifted to the revised curriculum',
        assignedBy: registrarId,
      });

      expect(changed?.currentCurriculumId).toBe(revised);
      expect(await history(id)).toMatchObject([
        { curriculumId, isCurrent: false, reason: null },
        { curriculumId: revised, isCurrent: true, reason: 'Shifted to the revised curriculum' },
      ]);

      // And back again: still one current row.
      await repository.changeCurriculum({
        id,
        curriculumId,
        reason: 'Back',
        assignedBy: registrarId,
      });
      const rowsNow = await history(id);
      expect(rowsNow).toHaveLength(3);
      expect(rowsNow.filter((row) => row.isCurrent).map((row) => row.curriculumId)).toEqual([curriculumId]);
    });

    it('refuses a curriculum of another course, unpublished, missing or already current', async () => {
      const { id, userId } = await admit();
      const otherCourse = await seedCourse(testDatabase.database);
      const other = await seedCurriculum(testDatabase.database, otherCourse);
      const draft = await seedCurriculum(testDatabase.database, courseId, {
        intakeSchoolYear: 2029,
        status: 'draft',
      });
      const change = (target: string) =>
        repository.changeCurriculum({ id, curriculumId: target, reason: 'x', assignedBy: userId });

      await expect(change(other)).rejects.toMatchObject({ status: 422 });
      await expect(change(draft)).rejects.toMatchObject({ status: 422 });
      await expect(change(missingId)).rejects.toMatchObject({ status: 422 });
      await expect(change(curriculumId)).rejects.toMatchObject({ status: 422 });
      expect(await history(id)).toHaveLength(1);
      await expect(
        repository.changeCurriculum({
          id: missingId,
          curriculumId,
          reason: 'x',
          assignedBy: userId,
        }),
      ).resolves.toBeNull();
    });
  });

  describe('recordConsent', () => {
    it('records consent once per version', async () => {
      const { id } = await admit();

      const consented = await repository.recordConsent(id, version);

      expect(consented).toMatchObject({ consentVersion: version, hasCurrentConsent: true });
      expect(consented?.consentGivenAt).not.toBeNull();
      await expect(repository.recordConsent(id, version)).rejects.toMatchObject({
        rule: 'consent-already-recorded',
      });
      await expect(repository.recordConsent(missingId, version)).resolves.toBeNull();
    });

    it('counts consent only for the current version', async () => {
      const { id } = await admit();
      await testDatabase.database
        .update(students)
        .set({ consentVersion: '2025-1', consentGivenAt: new Date() })
        .where(eq(students.id, id));

      await expect(repository.findById(id)).resolves.toMatchObject({
        consentVersion: '2025-1',
        hasCurrentConsent: false,
      });
      await expect(repository.recordConsent(id, version)).resolves.toMatchObject({
        hasCurrentConsent: true,
      });
    });
  });

  it('lists with filters, sorts and the course include', async () => {
    const otherCourse = await seedCourse(testDatabase.database);
    const otherCurriculum = await seedCurriculum(testDatabase.database, otherCourse);
    await admit({ name: 'Maria Dela Cruz' });
    const juan = await admit({
      name: 'Juan Santos',
      course: otherCourse,
      curriculum: otherCurriculum,
    });
    await admit({ name: 'Ana Reyes', admissionSchoolYear: 2026 });
    await repository.update({ id: juan.id, yearLevel: 'second', status: 'inactive' });

    expect(await numbers({})).toEqual(['2026-00001', '2027-00001', '2027-00002']);
    expect(await numbers({ sort: '-studentNumber' })).toEqual(['2027-00002', '2027-00001', '2026-00001']);
    expect(await numbers({ 'filter[studentNumber]': '2027-' })).toEqual(['2027-00001', '2027-00002']);
    expect(await numbers({ 'filter[courseId]': otherCourse })).toEqual(['2027-00002']);
    expect(await numbers({ 'filter[yearLevel]': 'second' })).toEqual(['2027-00002']);
    expect(await numbers({ 'filter[status]': 'active' })).toEqual(['2026-00001', '2027-00001']);
    expect(await numbers({ 'filter[admissionSchoolYear]': '2026' })).toEqual(['2026-00001']);
    expect(await numbers({ 'filter[name]': 'santos' })).toEqual(['2027-00002']);
    expect(await numbers({ 'filter[name]': 'REYES' })).toEqual(['2026-00001']);

    const page = await repository.findAll(
      studentsList.window(studentsList.schema.parse({ include: 'course' }), registrar),
    );
    expect(page.data[0]?.course).toMatchObject({ id: courseId });
    expect(page.meta).toMatchObject({ total: 3 });
  });

  it('audits creation, updates, curriculum changes and consent', async () => {
    const { id, userId } = await admit();
    const revised = await seedCurriculum(testDatabase.database, courseId, {
      intakeSchoolYear: 2028,
    });
    await repository.update({ id, yearLevel: 'second' });
    // Nothing changed: no entry.
    await repository.update({ id, yearLevel: 'second' });
    await asUser(userId, () =>
      repository.changeCurriculum({
        id,
        curriculumId: revised,
        reason: 'Revised',
        assignedBy: userId,
      }),
    );
    await repository.recordConsent(id, version);

    const entries = (await auditEntries(testDatabase.database)).filter((entry) => entry.subjectId === id);
    expect(entries.map(({ subjectType, event }) => [subjectType, event])).toEqual([
      ['student', 'created'],
      ['student', 'updated'],
      ['student', 'curriculum-changed'],
      ['student', 'consent-recorded'],
    ]);
    expect(entries[2]).toMatchObject({
      changes: { old: { curriculumId }, attributes: { curriculumId: revised } },
      properties: { reason: 'Revised' },
    });
  });
});
