import { eq } from 'drizzle-orm';
import type { ApplicationDecisionEnum } from '../../lib/enums/application-decision.js';
import type { ApplicationStatusEnum } from '../../lib/enums/application-status.js';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { caller, rows } from '../../../tests/helpers/list.js';
import {
  seedApplicant,
  seedApplication,
  seedCourse,
  seedCurriculum,
  seedDocuments,
  seedUser,
} from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { applicationDecisions } from '../../database/schemas/applications/application-decision.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applications } from '../../database/schemas/applications/application.js';
import { requirements } from '../../database/schemas/catalog/requirement.js';
import { studentCurricula } from '../../database/schemas/students/student-curriculum.js';
import { studentNumberCounters } from '../../database/schemas/students/student-number-counter.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { students } from '../../database/schemas/students/student.js';
import { userRoles } from '../../database/schemas/users/user-roles.js';
import { users } from '../../database/schemas/users/user.js';
import { decisionsList } from './decisions.list.js';
import { DecisionsRepository } from './decisions.repository.js';

describe('DecisionsRepository', () => {
  const { audit, asUser } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let database: typeof testDatabase.database;
  let repository: DecisionsRepository;
  let registrarId: string;
  let userId: string;
  let applicantId: string;
  let courseId: string;
  let applicationId: string;

  const decide = (decision: ApplicationDecisionEnum, id = applicationId, reason: string | null = null) =>
    repository.create({ applicationId: id, decision, reason, decidedBy: registrarId });
  const refused = (rule: string) => ({ response: { rule } });
  const setStatus = (status: ApplicationStatusEnum) =>
    database.update(applications).set({ status }).where(eq(applications.id, applicationId));
  const statusOf = async (id = applicationId) =>
    (await database.select().from(applications).where(eq(applications.id, id)))[0]?.status;
  const rolesOf = async () =>
    (await database.select().from(userRoles).where(eq(userRoles.userId, userId))).map((row) => row.role).toSorted();

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    ({ database } = testDatabase);
    repository = new DecisionsRepository(database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    registrarId = await seedUser(database);
    userId = await seedUser(database);
    await database.insert(userRoles).values({ userId, role: 'applicant' });
    applicantId = await seedApplicant(database, userId);
    courseId = await seedCourse(database);
    applicationId = await seedApplication(database, applicantId, {
      courseId,
      status: 'under-review',
    });
    await seedDocuments(database, applicationId);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it.each([
    ['submitted', 'waitlisted'],
    ['submitted', 'rejected'],
    ['submitted', 'admitted'],
    ['under-review', 'waitlisted'],
    ['under-review', 'rejected'],
    ['under-review', 'admitted'],
    ['waitlisted', 'rejected'],
    ['waitlisted', 'admitted'],
  ] as const)('decides %s as %s', async (status, decision) => {
    await seedCurriculum(database, courseId);
    await setStatus(status);

    await expect(decide(decision)).resolves.toMatchObject({ decision: { decision } });
    await expect(statusOf()).resolves.toBe(decision);
  });

  it.each([
    ['draft', 'application-not-submitted', ['admitted', 'waitlisted', 'rejected']],
    ['waitlisted', 'already-waitlisted', ['waitlisted']],
    ['rejected', 'application-rejected', ['admitted', 'waitlisted', 'rejected']],
    ['admitted', 'already-admitted', ['admitted', 'waitlisted', 'rejected']],
  ] as const)('refuses on %s with %s', async (status, rule, decisions) => {
    await seedCurriculum(database, courseId);
    await setStatus(status);

    for (const decision of decisions) {
      await expect(decide(decision)).rejects.toMatchObject(refused(rule));
    }
    await expect(statusOf()).resolves.toBe(status);
    await expect(database.select().from(applicationDecisions)).resolves.toEqual([]);
    await expect(auditEntries(database)).resolves.toEqual([]);
  });

  it('finds no missing or soft-deleted application', async () => {
    await expect(repository.findAccess(applicationId)).resolves.toEqual({ ownerId: userId });
    await expect(repository.findAccess(missingId)).resolves.toBeNull();
    await expect(decide('rejected', missingId)).resolves.toBeNull();

    await database.update(applications).set({ deletedAt: new Date() });
    await expect(repository.findAccess(applicationId)).resolves.toBeNull();
    await expect(decide('rejected')).resolves.toBeNull();
  });

  it("lists only the application's decisions, newest first", async () => {
    const first = await decide('waitlisted');
    await database.update(applicationDecisions).set({ decidedAt: new Date('2026-11-01T00:00:00.000Z') });
    const second = await decide('rejected', applicationId, 'No slot opened.');
    const otherId = await seedApplication(database, applicantId, { status: 'submitted' });
    await decide('waitlisted', otherId);

    const listed = await rows(
      repository.findAll(applicationId, decisionsList.window(decisionsList.schema.parse({}), caller('registrar'))),
    );
    expect(listed.map(({ id }) => id)).toEqual([second?.decision.id, first?.decision.id]);
    expect(listed[0]).toMatchObject({ reason: 'No slot opened.', decidedBy: registrarId });
  });

  it('logs the decision and its reason', async () => {
    const decided = await asUser(registrarId, () => decide('rejected', applicationId, 'Incomplete.'));

    const logged = await auditEntries(database);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      subjectType: 'application',
      subjectId: applicationId,
      event: 'decided',
      causerId: registrarId,
      changes: { old: { status: 'under-review' }, attributes: { status: 'rejected' } },
      properties: {
        applicationId,
        decisionId: decided?.decision.id,
        decision: 'rejected',
        reason: 'Incomplete.',
      },
    });
  });

  describe('admission', () => {
    const deletedAt = new Date();

    it('creates the student from the application', async () => {
      const curriculumId = await seedCurriculum(database, courseId);
      await database.insert(requirements).values([
        { id: 'owed', code: 'FORM_137', name: 'Form 137' },
        { id: 'also-owed', code: 'BIRTH_CERT', name: 'Birth certificate' },
        { id: 'optional', code: 'A', name: 'Optional', isRequired: false },
        { id: 'inactive', code: 'B', name: 'Inactive', deactivatedAt: deletedAt },
        { id: 'deleted', code: 'C', name: 'Deleted', deletedAt },
      ]);
      await database
        .update(applicants)
        .set({ middleName: 'Santos', suffix: 'Jr.' })
        .where(eq(applicants.id, applicantId));
      const [before] = await database.select().from(users).where(eq(users.id, userId));

      const student = (await decide('admitted'))?.student;
      expect(student).toEqual({ id: expect.any(String) as unknown, studentNumber: '2027-00001' });
      const studentId = student?.id;

      await expect(database.select().from(students)).resolves.toMatchObject([
        {
          id: studentId,
          userId,
          applicantId,
          courseId,
          studentNumber: '2027-00001',
          admissionSchoolYear: 2027,
          yearLevel: 'first',
          status: 'active',
        },
      ]);
      await expect(database.select().from(studentCurricula)).resolves.toMatchObject([
        { studentId, curriculumId, isCurrent: true, assignedBy: registrarId, reason: null },
      ]);
      const owed = await database.select().from(studentRequirements);
      expect(owed.map((row) => row.requirementId).toSorted()).toEqual(['also-owed', 'owed']);
      expect(owed.every((row) => row.status === 'pending' && row.studentId === studentId)).toBe(true);
      await expect(rolesOf()).resolves.toEqual(['applicant', 'student']);
      const [account] = await database.select().from(users).where(eq(users.id, userId));
      expect(account).toMatchObject({
        name: 'Maria Santos Dela Cruz Jr.',
        email: before?.email,
        emailVerifiedAt: before?.emailVerifiedAt,
      });

      const logged = await auditEntries(database);
      expect(logged.map(({ subjectType, event }) => [subjectType, event])).toEqual([
        ['application', 'decided'],
        ['student', 'created'],
        ['user', 'updated'],
        ['user', 'roles-assigned'],
        ['student-requirement', 'created'],
        ['student-requirement', 'created'],
        ['application', 'admitted'],
      ]);
      expect(logged.at(-1)).toMatchObject({
        subjectId: applicationId,
        properties: { applicationId, studentId, studentNumber: '2027-00001', curriculumId },
      });
    });

    it('refuses a second admission, of the application or the account', async () => {
      await seedCurriculum(database, courseId);
      await decide('admitted');
      const otherId = await seedApplication(database, applicantId, {
        courseId,
        intakeSchoolYear: 2028,
        status: 'submitted',
      });
      await seedCurriculum(database, courseId, { intakeSchoolYear: 2028 });

      await expect(decide('admitted')).rejects.toMatchObject(refused('already-admitted'));
      await expect(decide('admitted', otherId)).rejects.toMatchObject(refused('already-admitted'));
      await expect(statusOf(otherId)).resolves.toBe('submitted');
      await expect(database.select().from(students)).resolves.toHaveLength(1);
    });

    it('leaves nothing behind without a published curriculum', async () => {
      await seedCurriculum(database, courseId, { status: 'proposed' });
      await seedCurriculum(database, courseId, { intakeSchoolYear: 2028 });
      await seedCurriculum(database, await seedCourse(database));

      await expect(decide('admitted')).rejects.toMatchObject(refused('no-published-curriculum'));

      await expect(statusOf()).resolves.toBe('under-review');
      await expect(rolesOf()).resolves.toEqual(['applicant']);
      for (const table of [applicationDecisions, students, studentNumberCounters]) {
        await expect(database.select().from(table)).resolves.toEqual([]);
      }
      await expect(auditEntries(database)).resolves.toEqual([]);
    });

    describe('documents', () => {
      beforeEach(async () => {
        await seedCurriculum(database, courseId);
        await database.delete(applicationDocuments);
      });

      it.each(['identification', 'transcript', 'photo'] as const)(
        'refuses a missing, pending or rejected %s, leaving nothing behind',
        async (type) => {
          for (const status of [null, 'pending', 'rejected'] as const) {
            await database.delete(applicationDocuments);
            await seedDocuments(database, applicationId, { [type]: status });

            await expect(decide('admitted')).rejects.toMatchObject({
              response: {
                rule: 'documents-not-verified',
                documents: [{ type, status: status ?? 'missing' }],
              },
            });
          }

          await expect(statusOf()).resolves.toBe('under-review');
          await expect(rolesOf()).resolves.toEqual(['applicant']);
          for (const table of [applicationDecisions, students, studentNumberCounters]) {
            await expect(database.select().from(table)).resolves.toEqual([]);
          }
          await expect(auditEntries(database)).resolves.toEqual([]);
        },
      );

      it('refuses an unverified optional document, and lists every problem', async () => {
        await seedDocuments(database, applicationId, { photo: null, other: 'pending' });

        await expect(decide('admitted')).rejects.toMatchObject({
          response: {
            documents: [
              { type: 'photo', status: 'missing' },
              { type: 'other', status: 'pending' },
            ],
          },
        });
      });

      it('judges the latest live document of each type', async () => {
        await seedDocuments(database, applicationId, { photo: 'rejected' });
        const latest = async (status: 'pending' | 'verified', day: number) =>
          database.insert(applicationDocuments).values({
            applicationId,
            type: 'photo',
            status,
            originalName: 'photo.png',
            path: `${day}.png`,
            mimeType: 'image/png',
            sizeBytes: 1,
            uploadedBy: userId,
            uploadedAt: new Date(),
            createdAt: new Date(Date.UTC(2026, 10, day)),
          });
        await latest('verified', 2);
        await latest('pending', 3);
        await expect(decide('admitted')).rejects.toMatchObject(refused('documents-not-verified'));

        await database
          .update(applicationDocuments)
          .set({ deletedAt })
          .where(eq(applicationDocuments.status, 'pending'));
        await expect(decide('admitted')).resolves.toMatchObject({ decision: { decision: 'admitted' } });
      });

      it.each(['waitlisted', 'rejected'] as const)('does not matter when %s', async (decision) => {
        await expect(decide(decision)).resolves.toMatchObject({ decision: { decision } });
      });
    });

    it('gives the number back when a later step fails', async () => {
      await seedCurriculum(database, courseId);
      // The last step of the transaction.
      const record = audit.record.bind(audit);
      const spy = vi.spyOn(audit, 'record').mockImplementation((tx, entry) => {
        if (entry.event === 'admitted') throw new Error('Failed.');
        return record(tx, entry);
      });
      await expect(decide('admitted')).rejects.toThrow('Failed.');
      spy.mockRestore();

      await expect(database.select().from(students)).resolves.toEqual([]);
      await expect(rolesOf()).resolves.toEqual(['applicant']);
      await decide('admitted');
      await expect(database.select().from(students)).resolves.toMatchObject([{ studentNumber: '2027-00001' }]);
    });

    it('refuses a deleted profile, which can still be rejected', async () => {
      await seedCurriculum(database, courseId);
      await database.update(applicants).set({ deletedAt });

      await expect(decide('admitted')).rejects.toMatchObject(refused('applicant-profile-missing'));
      await expect(decide('rejected', applicationId, 'Withdrawn.')).resolves.toMatchObject({
        student: null,
      });
    });
  });
});
