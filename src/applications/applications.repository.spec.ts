import { ConflictException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../tests/helpers/list.js';
import { seedApplicant, seedApplication, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../database/schemas/applications/application-document.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { applicationsList } from './applications.list.js';
import { ApplicationsRepository } from './applications.repository.js';

describe('ApplicationsRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicationsRepository;
  let ownerId: string;
  let applicantId: string;

  const input = () => ({
    applicantId,
    intakeSchoolYear: 2027,
    lastCompletedStep: 1,
    consent: true,
  });
  const missingId = '00000000-0000-4000-8000-000000000000';
  const open = { requireOpen: true };
  const any = { requireOpen: false };

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicationsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    ownerId = await seedUser(testDatabase.database);
    applicantId = await seedApplicant(testDatabase.database, ownerId);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates a draft that hasn't been submitted", async () => {
    const created = await repository.create(input());

    expect(created).toEqual({
      ...input(),
      id: expect.any(String) as unknown,
      status: 'draft',
      submittedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: created,
      access: { ownerId, open: true },
    });
  });

  it('files nothing under a soft-deleted profile', async () => {
    const draft = await repository.create(input());
    await testDatabase.database.update(applicants).set({ deletedAt: new Date() });

    await expect(repository.findApplicantId(ownerId)).resolves.toBeNull();
    for (const write of [
      () => repository.create({ ...input(), intakeSchoolYear: 2028 }),
      () => repository.submit(draft.id),
    ]) {
      await expect(write()).rejects.toMatchObject({
        response: { rule: 'applicant-profile-missing' },
      });
    }
    await expect(repository.findById(draft.id)).resolves.toMatchObject({
      record: { status: 'draft' },
    });
  });

  it('pages, filters, sorts and includes the applicant', async () => {
    for (const year of [2025, 2026, 2027]) {
      await seedApplication(testDatabase.database, applicantId, {
        intakeSchoolYear: year,
        status: year === 2026 ? 'submitted' : 'draft',
      });
    }
    const window = (raw: Record<string, string>) =>
      applicationsList.window(applicationsList.schema.parse(raw), caller('admin'));

    const second = await repository.findAll(window({ perPage: '2', page: '2', sort: '-intakeSchoolYear' }));
    expect(second.meta).toEqual({ page: 2, perPage: 2, total: 3, lastPage: 2 });
    expect(second.data.map((row) => row.intakeSchoolYear)).toEqual([2025]);
    expect(second.data[0]).not.toHaveProperty('applicant');

    const submitted = await repository.findAll(window({ 'filter[status]': 'submitted', include: 'applicant' }));
    expect(submitted.meta.total).toBe(1);
    expect(submitted.data[0]).toMatchObject({
      intakeSchoolYear: 2026,
      applicant: { id: applicantId, userId: ownerId },
    });

    const others = await repository.findAll(window({}), missingId);
    expect(others).toEqual({
      data: [],
      meta: { page: 1, perPage: 15, total: 0, lastPage: 1 },
    });
  });

  it("lists everyone's applications, or one owner's", async () => {
    const mine = await repository.create(input());
    const otherApplicant = await seedApplicant(testDatabase.database);
    await seedApplication(testDatabase.database, otherApplicant);

    await expect(rows(repository.findAll(everything()))).resolves.toHaveLength(2);
    await expect(rows(repository.findAll(everything(), ownerId))).resolves.toEqual([mine]);
    await expect(rows(repository.findAll(everything(), missingId))).resolves.toEqual([]);
  });

  it('allows one application per applicant per school year', async () => {
    await repository.create(input());
    const second = await repository.create({
      ...input(),
      intakeSchoolYear: 2028,
    });
    const otherApplicant = await seedApplicant(testDatabase.database);

    await expect(repository.create({ ...input(), applicantId: otherApplicant })).resolves.toMatchObject({
      intakeSchoolYear: 2027,
    });
    await expect(repository.create(input())).rejects.toThrow(ConflictException);
    await expect(repository.update({ id: second.id, intakeSchoolYear: 2027 }, open)).rejects.toThrow(ConflictException);
  });

  it('finds the applicant profile of a user', async () => {
    await expect(repository.findApplicantId(ownerId)).resolves.toBe(applicantId);
    await expect(repository.findApplicantId(missingId)).resolves.toBeNull();
  });

  it('returns null when the application does not exist', async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(repository.update({ id: missingId, lastCompletedStep: 2 }, any)).resolves.toBeNull();
    await expect(repository.submit(missingId)).resolves.toBeNull();
    await expect(repository.changeStatus(missingId, 'admitted')).resolves.toBeNull();
  });

  it('updates only the fields it is given', async () => {
    const created = await repository.create(input());

    await expect(repository.update({ id: created.id, lastCompletedStep: 2 }, open)).resolves.toEqual({
      ...created,
      lastCompletedStep: 2,
    });
    await expect(repository.update({ id: created.id }, open)).resolves.toMatchObject({ lastCompletedStep: 2 });
  });

  it('submits a draft once, stamping the time', async () => {
    const { id } = await repository.create(input());
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T08:00:00.000Z'));

    await expect(repository.submit(id)).resolves.toMatchObject({
      status: 'submitted',
      submittedAt: '2026-11-28T08:00:00.000Z',
    });
    await expect(repository.submit(id)).rejects.toThrow(ConflictException);
    await expect(repository.findById(id)).resolves.toMatchObject({
      access: { open: false },
    });
  });

  it("won't submit without consent", async () => {
    const { id } = await repository.create({ ...input(), consent: false });

    await expect(repository.submit(id)).rejects.toThrow('Give consent');
    await expect(repository.findById(id)).resolves.toMatchObject({
      record: { status: 'draft', submittedAt: null },
    });
  });

  it('reviews only what has been submitted', async () => {
    const { id } = await repository.create(input());

    await expect(repository.changeStatus(id, 'admitted')).rejects.toThrow(ConflictException);
    await repository.submit(id);

    await expect(repository.changeStatus(id, 'under-review')).resolves.toMatchObject({ status: 'under-review' });
    await expect(repository.changeStatus(id, 'rejected')).resolves.toMatchObject({ status: 'rejected' });
  });

  // The service saw a draft, then it was submitted before the write.
  it('refuses a draft-only write once the application is submitted', async () => {
    const { id } = await repository.create(input());
    await repository.submit(id);

    await expect(repository.update({ id, lastCompletedStep: 3 }, open)).rejects.toThrow(ConflictException);
    await expect(repository.delete(id, open)).rejects.toThrow(ConflictException);
    await expect(repository.findById(id)).resolves.toMatchObject({
      record: { lastCompletedStep: 1 },
    });
    await expect(repository.update({ id, lastCompletedStep: 3 }, any)).resolves.toMatchObject({ lastCompletedStep: 3 });
    await expect(repository.delete(id, any)).resolves.toBe(true);
  });

  it('keeps an application that still has documents', async () => {
    const { id } = await repository.create(input());
    await testDatabase.database.insert(applicationDocuments).values({
      applicationId: id,
      type: 'photo',
      originalName: 'p.png',
      path: 'p.png',
      mimeType: 'image/png',
      sizeBytes: 1,
      status: 'pending',
      uploadedAt: new Date(),
    });

    await expect(repository.delete(id, open)).rejects.toThrow("Delete the application's documents first.");
  });

  it('reports whether a delete removed a row', async () => {
    const { id } = await repository.create(input());

    await expect(repository.delete(id, any)).resolves.toBe(true);
    await expect(repository.delete(id, any)).resolves.toBe(false);
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs create, update, submit, status change and delete', async () => {
      const created = await asUser(ownerId, () => repository.create(input()));
      await repository.update({ id: created.id, lastCompletedStep: 2 }, open);
      await repository.update({ id: created.id, lastCompletedStep: 2 }, open);
      await repository.submit(created.id);
      await repository.changeStatus(created.id, 'admitted');
      await repository.delete(created.id, any);

      expect((await entries()).map((entry) => entry.event)).toEqual([
        'created',
        'updated',
        'submitted',
        'updated',
        'deleted',
      ]);
      expect((await entries())[0]).toMatchObject({
        subjectType: 'application',
        subjectId: created.id,
        causerId: ownerId,
      });
      expect((await entries())[1]?.changes).toEqual({
        old: { lastCompletedStep: 1 },
        attributes: { lastCompletedStep: 2 },
      });
      expect((await entries())[2]).toMatchObject({
        description: 'Submitted application',
        changes: {
          old: { status: 'draft', submittedAt: null },
          attributes: {
            status: 'submitted',
            submittedAt: expect.any(String) as unknown,
          },
        },
      });
      expect((await entries())[3]?.changes).toEqual({
        old: { status: 'submitted' },
        attributes: { status: 'admitted' },
      });
    });

    it('logs nothing when a rule refuses the write', async () => {
      const id = await seedApplication(testDatabase.database, applicantId, {
        status: 'submitted',
      });

      await expect(repository.update({ id, lastCompletedStep: 3 }, open)).rejects.toThrow(RuleViolation);
      await expect(repository.submit(id)).rejects.toThrow(RuleViolation);
      await expect(repository.delete(id, open)).rejects.toThrow(RuleViolation);

      expect(await entries()).toEqual([]);
    });
  });
});
