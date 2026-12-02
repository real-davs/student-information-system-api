import { ConflictException, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { seedApplicant, seedApplication, seedCourse, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../database/schemas/applications/application-document.js';
import { courses } from '../database/schemas/catalog/course.js';
import { users } from '../database/schemas/users/user.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { applicationsList } from './applications.list.js';
import { ApplicationsRepository } from './applications.repository.js';

describe('ApplicationsRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicationsRepository;
  let ownerId: string;
  let applicantId: string;
  let courseId: string;

  const input = () => ({
    applicantId,
    courseId,
    intakeSchoolYear: 2027,
    lastCompletedStep: 1,
    createdBy: ownerId,
  });
  const own = { namedApplicant: false };
  const create = (overrides: Partial<ReturnType<typeof input>> = {}) =>
    repository.create({ ...input(), ...overrides }, own);
  const missingId = '00000000-0000-4000-8000-000000000000';
  const open = { requireOpen: true };
  const any = { requireOpen: false };
  const staff = { activeCoursesOnly: false };

  const window = (raw: Record<string, string> = {}) =>
    applicationsList.window(applicationsList.schema.parse(raw), caller('admin', 'registrar'));
  const list = (raw: Record<string, string> = {}) => repository.findAll(window(raw), staff);

  const changeCourse = (id: string, values: Partial<typeof courses.$inferInsert>) =>
    testDatabase.database.update(courses).set(values).where(eq(courses.id, id));

  const addDocument = (
    applicationId: string,
    status: 'pending' | 'verified' | 'rejected',
    deletedAt: Date | null = null,
  ) =>
    testDatabase.database.insert(applicationDocuments).values({
      applicationId,
      type: 'photo',
      originalName: 'p.png',
      path: 'p.png',
      mimeType: 'image/png',
      sizeBytes: 1,
      status,
      uploadedBy: ownerId,
      uploadedAt: new Date(),
      deletedAt,
    });

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicationsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    ownerId = await seedUser(testDatabase.database);
    applicantId = await seedApplicant(testDatabase.database, ownerId);
    courseId = await seedCourse(testDatabase.database);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates a draft that hasn't been submitted or consented to", async () => {
    const created = await create();

    expect(created).toEqual({
      ...input(),
      id: expect.any(String) as unknown,
      status: 'draft',
      submittedAt: null,
      consentGivenAt: null,
      createdAt: expect.any(String) as unknown,
      deletedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: { ...created, documentsCount: 0, verifiedDocumentsCount: 0 },
      access: { ownerId, open: true },
    });
  });

  it('files nothing under a soft-deleted profile', async () => {
    const draft = await create();
    await testDatabase.database.update(applicants).set({ deletedAt: new Date() });

    await expect(repository.findApplicantId(ownerId)).resolves.toBeNull();
    for (const write of [() => create({ intakeSchoolYear: 2028 }), () => repository.submit(draft.id)]) {
      await expect(write()).rejects.toMatchObject({
        response: { rule: 'applicant-profile-missing' },
      });
    }
    await expect(repository.findById(draft.id)).resolves.toMatchObject({
      record: { status: 'draft' },
    });
  });

  it("answers 404 when a registrar's applicant is missing or deleted", async () => {
    const named = { namedApplicant: true };

    await expect(repository.create({ ...input(), applicantId: missingId }, named)).rejects.toThrow(NotFoundException);
    await testDatabase.database.update(applicants).set({ deletedAt: new Date() });
    await expect(repository.create(input(), named)).rejects.toThrow(NotFoundException);
  });

  it('takes only a course that exists and is active', async () => {
    const deactivated = await seedCourse(testDatabase.database, { deactivated: true });
    const draft = await create();

    for (const write of [
      () => create({ courseId: deactivated, intakeSchoolYear: 2028 }),
      () => repository.update({ id: draft.id, courseId: deactivated }, open),
    ]) {
      await expect(write()).rejects.toMatchObject({ response: { rule: 'record-deactivated' } });
    }
    await expect(create({ courseId: missingId })).rejects.toMatchObject({ status: 422 });
    await expect(repository.update({ id: draft.id, courseId: missingId }, open)).rejects.toMatchObject({ status: 422 });
    await expect(list()).resolves.toMatchObject({ meta: { total: 1 } });
  });

  it.each(['deactivatedAt', 'deletedAt'] as const)(
    'saves a draft but refuses to submit it once its course has %s set',
    async (column) => {
      const { id } = await create();
      await changeCourse(courseId, { [column]: new Date() });

      await expect(repository.update({ id, courseId, lastCompletedStep: 3 }, open)).resolves.toMatchObject({
        lastCompletedStep: 3,
      });
      await expect(repository.submit(id)).rejects.toMatchObject({
        response: { rule: 'record-deactivated' },
      });
      await expect(repository.findById(id)).resolves.toMatchObject({
        record: { status: 'draft', submittedAt: null, consentGivenAt: null },
      });
    },
  );

  it('counts live documents, and the verified ones', async () => {
    const { id } = await create();
    const other = await create({ intakeSchoolYear: 2028 });
    for (const status of ['verified', 'verified', 'pending', 'rejected'] as const) {
      await addDocument(id, status);
    }
    await addDocument(id, 'verified', new Date());
    await addDocument(other.id, 'pending');
    await addDocument(other.id, 'pending', new Date());

    await expect(repository.findById(id)).resolves.toMatchObject({
      record: { documentsCount: 4, verifiedDocumentsCount: 2 },
    });
    await expect(rows(list({ sort: 'intakeSchoolYear' }))).resolves.toMatchObject([
      { documentsCount: 4, verifiedDocumentsCount: 2 },
      { documentsCount: 1, verifiedDocumentsCount: 0 },
    ]);
  });

  it('pages, filters, sorts and includes', async () => {
    for (const year of [2025, 2026, 2027]) {
      await seedApplication(testDatabase.database, applicantId, {
        intakeSchoolYear: year,
        status: year === 2026 ? 'submitted' : 'draft',
        courseId,
      });
    }
    const otherApplicant = await seedApplicant(testDatabase.database);
    await seedApplication(testDatabase.database, otherApplicant, { intakeSchoolYear: 2030 });

    const second = await list({
      perPage: '2',
      page: '2',
      sort: '-intakeSchoolYear',
      'filter[applicantId]': applicantId,
    });
    expect(second.meta).toEqual({ page: 2, perPage: 2, total: 3, lastPage: 2 });
    expect(second.data.map((row) => row.intakeSchoolYear)).toEqual([2025]);
    expect(second.data[0]).not.toHaveProperty('applicant');
    expect(second.data[0]).not.toHaveProperty('course');

    const submitted = await list({ 'filter[status]': 'submitted', include: 'applicant,course' });
    expect(submitted.meta.total).toBe(1);
    expect(submitted.data[0]).toMatchObject({
      intakeSchoolYear: 2026,
      applicant: { id: applicantId, userId: ownerId },
      course: { id: courseId },
    });

    await expect(list({ 'filter[courseId]': courseId })).resolves.toMatchObject({
      meta: { total: 3 },
    });
    await expect(list({ 'filter[intakeSchoolYear]': '2030' })).resolves.toMatchObject({
      meta: { total: 1 },
    });
    // The enum's order: drafts first.
    const byStatus = await rows(list({ sort: '-status' }));
    expect(byStatus[0]?.status).toBe('submitted');
  });

  it("searches by the applicant's name or email", async () => {
    await create();
    const otherApplicant = await seedApplicant(testDatabase.database);
    await testDatabase.database
      .update(applicants)
      .set({ firstName: 'Juan', lastName: 'Santos', email: 'juan@example.com' })
      .where(eq(applicants.id, otherApplicant));
    await seedApplication(testDatabase.database, otherApplicant);

    for (const [search, total] of [
      ['santos JUAN', 1],
      ['juan@example', 1],
      ['maria cruz', 1],
      ['%', 0],
      ['', 2],
    ] as const) {
      await expect(list({ 'filter[search]': search })).resolves.toMatchObject({
        meta: { total },
      });
    }
  });

  it("leaves out an included record the caller couldn't read", async () => {
    const { id } = await create();
    const include = new Set(['applicant', 'course'] as const);
    const shown = async (activeCoursesOnly: boolean) =>
      (await repository.findById(id, { include, activeCoursesOnly }))?.record;

    await changeCourse(courseId, { deactivatedAt: new Date() });
    await expect(shown(false)).resolves.toHaveProperty('course');
    await expect(shown(true)).resolves.not.toHaveProperty('course');

    await changeCourse(courseId, { deactivatedAt: null, deletedAt: new Date() });
    await testDatabase.database.update(applicants).set({ deletedAt: new Date() });
    await expect(shown(false)).resolves.not.toHaveProperty('course');
    await expect(shown(false)).resolves.not.toHaveProperty('applicant');
  });

  it("lists everyone's applications, or one owner's", async () => {
    const mine = await create();
    const otherApplicant = await seedApplicant(testDatabase.database);
    await seedApplication(testDatabase.database, otherApplicant);

    await expect(rows(list())).resolves.toHaveLength(2);
    await expect(rows(repository.findAll(window(), { ...staff, ownerId }))).resolves.toMatchObject([{ id: mine.id }]);
    await expect(rows(repository.findAll(window(), { ...staff, ownerId: missingId }))).resolves.toEqual([]);
  });

  it('allows one application per applicant, course and school year', async () => {
    await create();
    const second = await create({ intakeSchoolYear: 2028 });
    const otherApplicant = await seedApplicant(testDatabase.database);
    const otherCourse = await seedCourse(testDatabase.database);

    await expect(create({ applicantId: otherApplicant })).resolves.toMatchObject({ courseId });
    await expect(create({ courseId: otherCourse })).resolves.toMatchObject({
      intakeSchoolYear: 2027,
    });
    await expect(create()).rejects.toThrow(ConflictException);
    await expect(repository.update({ id: second.id, intakeSchoolYear: 2027 }, open)).rejects.toThrow(ConflictException);
  });

  it('counts a soft-deleted application as a duplicate', async () => {
    const { id } = await create();
    await repository.delete(id);

    await expect(create()).rejects.toThrow('Restore that record instead.');
  });

  it('finds the applicant profile of a user', async () => {
    await expect(repository.findApplicantId(ownerId)).resolves.toBe(applicantId);
    await expect(repository.findApplicantId(missingId)).resolves.toBeNull();
  });

  it("finds what a status email needs, with the account's email", async () => {
    const { database } = testDatabase;
    const { id } = await create();
    await changeCourse(courseId, { name: 'Nursing', deletedAt: new Date() });
    await database.update(users).set({ email: 'account@example.com' }).where(eq(users.id, ownerId));
    // The decision stands, even under a deleted profile.
    await database.update(applicants).set({ email: 'profile@example.com', deletedAt: new Date() });

    await expect(repository.findMailDetails(id)).resolves.toEqual({
      email: 'account@example.com',
      course: 'Nursing',
      intakeSchoolYear: 2027,
    });
    await expect(repository.findMailDetails(missingId)).resolves.toBeNull();
  });

  it('returns null or false when the application does not exist', async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(repository.update({ id: missingId, lastCompletedStep: 2 }, any)).resolves.toBeNull();
    await expect(repository.submit(missingId)).resolves.toBeNull();
    await expect(repository.startReview(missingId)).resolves.toBeNull();
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.restore(missingId)).resolves.toBeNull();
    await expect(repository.forceDelete(missingId)).resolves.toBe(false);
  });

  it('saves a draft to resume, changing only the fields it is given', async () => {
    const created = await create();

    await expect(repository.update({ id: created.id, lastCompletedStep: 2 }, open)).resolves.toEqual({
      ...created,
      lastCompletedStep: 2,
    });
    await expect(repository.update({ id: created.id }, open)).resolves.toMatchObject({
      lastCompletedStep: 2,
    });
  });

  it('submits a draft once, stamping the time and the consent', async () => {
    const { id } = await create();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T08:00:00.000Z'));

    await expect(repository.submit(id)).resolves.toMatchObject({
      status: 'submitted',
      submittedAt: '2026-11-28T08:00:00.000Z',
      consentGivenAt: '2026-11-28T08:00:00.000Z',
    });
    await expect(repository.submit(id)).rejects.toMatchObject({
      response: { rule: 'application-not-draft' },
    });
    await expect(repository.findById(id)).resolves.toMatchObject({ access: { open: false } });
  });

  it('starts a review of a submitted application only', async () => {
    const { id } = await create();
    const refused = { response: { rule: 'application-not-submitted' } };

    await expect(repository.startReview(id)).rejects.toMatchObject(refused);
    await repository.submit(id);
    await expect(repository.startReview(id)).resolves.toMatchObject({ status: 'under-review' });
    await expect(repository.startReview(id)).rejects.toMatchObject(refused);
  });

  // The service saw a draft, then it was submitted before the write.
  it('refuses a draft-only write once the application is submitted', async () => {
    const { id } = await create();
    await repository.submit(id);

    await expect(repository.update({ id, lastCompletedStep: 3 }, open)).rejects.toMatchObject({
      response: { rule: 'application-not-draft' },
    });
    await expect(repository.findById(id)).resolves.toMatchObject({
      record: { lastCompletedStep: 1 },
    });
    await expect(repository.update({ id, lastCompletedStep: 3 }, any)).resolves.toMatchObject({
      lastCompletedStep: 3,
    });
  });

  it('hides a soft-deleted application until it is restored', async () => {
    const { id } = await create();

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(rows(list())).resolves.toEqual([]);
    await expect(rows(list({ 'filter[trashed]': 'only' }))).resolves.toMatchObject([
      { id, deletedAt: expect.any(String) as unknown },
    ]);
    await expect(repository.update({ id, lastCompletedStep: 2 }, any)).resolves.toBeNull();
    await expect(repository.update({ id, lastCompletedStep: 2 }, open)).rejects.toThrow(NotFoundException);
    await expect(repository.submit(id)).resolves.toBeNull();
    await expect(repository.startReview(id)).resolves.toBeNull();

    await expect(repository.restore(id)).resolves.toMatchObject({ deletedAt: null });
    await expect(repository.findById(id)).resolves.toMatchObject({ record: { id } });
  });

  it('deletes for good only a deleted application without documents', async () => {
    const { id } = await create();
    await addDocument(id, 'pending');

    await expect(repository.forceDelete(id)).rejects.toMatchObject({
      response: { rule: 'record-not-deleted' },
    });
    await repository.delete(id);
    await expect(repository.forceDelete(id)).rejects.toThrow('still has documents');
    await testDatabase.database.delete(applicationDocuments);

    await expect(repository.forceDelete(id)).resolves.toBe(true);
    await expect(repository.restore(id)).resolves.toBeNull();
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs every write that changes something', async () => {
      const created = await asUser(ownerId, () => create());
      await repository.update({ id: created.id, lastCompletedStep: 2 }, open);
      await repository.update({ id: created.id, lastCompletedStep: 2 }, open);
      await repository.submit(created.id);
      await repository.startReview(created.id);
      await repository.delete(created.id);
      await repository.restore(created.id);
      await repository.restore(created.id);
      await repository.delete(created.id);
      await repository.forceDelete(created.id);

      const logged = await entries();
      expect(logged.map((entry) => entry.event)).toEqual([
        'created',
        'updated',
        'submitted',
        'review-started',
        'deleted',
        'restored',
        'deleted',
        'force-deleted',
      ]);
      expect(logged[0]).toMatchObject({
        subjectType: 'application',
        subjectId: created.id,
        causerId: ownerId,
      });
      expect(logged[1]?.changes).toEqual({
        old: { lastCompletedStep: 1 },
        attributes: { lastCompletedStep: 2 },
      });
      expect(logged[2]).toMatchObject({
        description: 'Submitted application',
        changes: {
          old: { status: 'draft', submittedAt: null, consentGivenAt: null },
          attributes: {
            status: 'submitted',
            submittedAt: expect.any(String) as unknown,
            consentGivenAt: expect.any(String) as unknown,
          },
        },
      });
      expect(logged[3]?.changes).toEqual({
        old: { status: 'submitted' },
        attributes: { status: 'under-review' },
      });
    });

    it('logs nothing when a rule refuses the write', async () => {
      const id = await seedApplication(testDatabase.database, applicantId, {
        status: 'under-review',
      });

      await expect(repository.update({ id, lastCompletedStep: 3 }, open)).rejects.toThrow(RuleViolation);
      await expect(repository.submit(id)).rejects.toThrow(RuleViolation);
      await expect(repository.startReview(id)).rejects.toThrow(RuleViolation);
      await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);

      expect(await entries()).toEqual([]);
    });
  });
});
