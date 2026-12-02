import { eq } from 'drizzle-orm';
import type { ApplicationDocumentStatusEnum } from '../lib/enums/application-document-status.js';
import type { ApplicationDocumentTypeEnum } from '../lib/enums/application-document-type.js';
import type { ApplicationStatusEnum } from '../lib/enums/application-status.js';
import { seedApplicant, seedApplication, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { applicationDocuments } from '../database/schemas/applications/application-document.js';
import { applications } from '../database/schemas/applications/application.js';
import { AdmissionsSummaryRepository } from './admissions-summary.repository.js';

describe('AdmissionsSummaryRepository', () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: AdmissionsSummaryRepository;
  let userId: string;
  let applicantId: string;

  const application = async (status: ApplicationStatusEnum, changes: { submittedAt?: Date; deletedAt?: Date } = {}) => {
    const id = await seedApplication(testDatabase.database, applicantId, { status });
    if (Object.keys(changes).length > 0) {
      await testDatabase.database.update(applications).set(changes).where(eq(applications.id, id));
    }
    return id;
  };

  const submittedAt = (time: string, deletedAt?: Date) =>
    application('submitted', { submittedAt: new Date(time), ...(deletedAt && { deletedAt }) });

  const document = async (
    applicationId: string,
    {
      type = 'identification',
      status = 'pending',
      uploadedAt = '2026-10-20T00:00:00.000Z',
      deletedAt = null,
    }: {
      type?: ApplicationDocumentTypeEnum;
      status?: ApplicationDocumentStatusEnum;
      uploadedAt?: string;
      deletedAt?: Date | null;
    } = {},
  ) => {
    await testDatabase.database.insert(applicationDocuments).values({
      applicationId,
      type,
      status,
      originalName: 'id.pdf',
      path: 'a1b2.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy: userId,
      uploadedAt: new Date(uploadedAt),
      deletedAt,
    });
  };

  const perWeek = (now: string, weeks = 2, timezone = 'Asia/Manila') =>
    repository.submissionsPerWeek({ weeks, timezone, now: new Date(now) });

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new AdmissionsSummaryRepository(testDatabase.database);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    userId = await seedUser(testDatabase.database);
    applicantId = await seedApplicant(testDatabase.database, userId);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('lists everything as zero for an empty database', async () => {
    await expect(repository.statusCounts()).resolves.toEqual({
      draft: 0,
      submitted: 0,
      'under-review': 0,
      admitted: 0,
      waitlisted: 0,
      rejected: 0,
    });
    await expect(perWeek('2026-10-21T04:00:00Z')).resolves.toEqual([
      { weekStart: '2026-10-05', count: 0 },
      { weekStart: '2026-10-12', count: 0 },
    ]);
    await expect(repository.documentBacklog()).resolves.toEqual({
      pendingTotal: 0,
      applications: 0,
      oldestPendingSince: null,
      byType: { identification: 0, transcript: 0, photo: 0, other: 0 },
    });
  });

  it('counts live applications by status', async () => {
    for (const status of ['draft', 'submitted', 'submitted', 'waitlisted'] as const) {
      await application(status);
    }
    await application('submitted', { deletedAt: new Date() });

    await expect(repository.statusCounts()).resolves.toEqual({
      draft: 1,
      submitted: 2,
      'under-review': 0,
      admitted: 0,
      waitlisted: 1,
      rejected: 0,
    });
  });

  describe('submissionsPerWeek', () => {
    it('starts weeks at midnight on Monday in the time zone', async () => {
      // Monday 12 October starts in Manila at 16:00 UTC on Sunday.
      await submittedAt('2026-10-11T15:59:59.999Z');
      await submittedAt('2026-10-11T16:00:00.000Z');
      await submittedAt('2026-10-18T15:59:59.999Z');
      // The current week, then one before the first.
      await submittedAt('2026-10-18T16:00:00.000Z');
      await submittedAt('2026-10-04T15:59:59.999Z');

      await expect(perWeek('2026-10-21T04:00:00Z')).resolves.toEqual([
        { weekStart: '2026-10-05', count: 1 },
        { weekStart: '2026-10-12', count: 2 },
      ]);
      await expect(perWeek('2026-10-21T04:00:00Z', 2, 'UTC')).resolves.toEqual([
        { weekStart: '2026-10-05', count: 2 },
        { weekStart: '2026-10-12', count: 2 },
      ]);
    });

    it('adds the current week once it ends', async () => {
      await expect(perWeek('2026-10-18T15:59:59.999Z', 1)).resolves.toMatchObject([{ weekStart: '2026-10-05' }]);
      await expect(perWeek('2026-10-18T16:00:00.000Z', 1)).resolves.toMatchObject([{ weekStart: '2026-10-12' }]);
    });

    it('keeps weeks starting at midnight across a clock change', async () => {
      // New York leaves daylight saving on Sunday 1 November: midnight moves from 04:00 to 05:00 UTC.
      await submittedAt('2026-10-26T04:00:00.000Z');
      await submittedAt('2026-11-02T04:59:59.999Z');
      await submittedAt('2026-11-02T05:00:00.000Z');

      await expect(perWeek('2026-11-11T12:00:00Z', 3, 'America/New_York')).resolves.toEqual([
        { weekStart: '2026-10-19', count: 0 },
        { weekStart: '2026-10-26', count: 2 },
        { weekStart: '2026-11-02', count: 1 },
      ]);
    });

    it('counts any status by submittedAt, and leaves out deleted applications', async () => {
      const inWeek = new Date('2026-10-13T00:00:00Z');
      await application('admitted', { submittedAt: inWeek });
      await application('rejected', { submittedAt: inWeek });
      await submittedAt('2026-10-13T00:00:00Z', new Date());
      await application('draft');

      await expect(perWeek('2026-10-21T04:00:00Z', 1)).resolves.toEqual([{ weekStart: '2026-10-12', count: 2 }]);
    });
  });

  it('counts pending documents on applications up for review only', async () => {
    const submitted = await application('submitted');
    await document(submitted);
    await document(submitted, { type: 'transcript', uploadedAt: '2026-10-14T01:12:00.000Z' });
    await document(await application('under-review'), { type: 'transcript' });
    await document(await application('waitlisted'), { type: 'photo' });

    // All older than the rest, so counting one would also change the oldest.
    const uploadedAt = '2026-01-01T00:00:00.000Z';
    for (const status of ['draft', 'admitted', 'rejected'] as const) {
      await document(await application(status), { uploadedAt });
    }
    await document(submitted, { status: 'verified', uploadedAt });
    await document(submitted, { status: 'rejected', uploadedAt });
    await document(submitted, { deletedAt: new Date(), uploadedAt });
    await document(await application('submitted', { deletedAt: new Date() }), { uploadedAt });

    await expect(repository.documentBacklog()).resolves.toEqual({
      pendingTotal: 4,
      applications: 3,
      oldestPendingSince: '2026-10-14T01:12:00.000Z',
      byType: { identification: 1, transcript: 2, photo: 1, other: 0 },
    });
  });
});
