import { NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { ApplicationStatusEnum } from '../../lib/enums/application-status.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../../tests/helpers/list.js';
import { seedApplicant, seedApplication, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applications } from '../../database/schemas/applications/application.js';
import { applicationDocumentsList } from './application-documents.list.js';
import { ApplicationDocumentsRepository } from './application-documents.repository.js';

describe('ApplicationDocumentsRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicationDocumentsRepository;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const owner = { replacementOnly: true };
  const staff = { replacementOnly: false };
  let ownerId: string;
  let staffId: string;
  let applicantId: string;
  let applicationId: string;
  let clock: number;

  const fields = () => ({
    applicationId,
    type: 'identification' as ApplicationDocument['type'],
    originalName: 'id.pdf',
    path: 'a1b2.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    uploadedBy: ownerId,
  });

  /**
   * Uploads, then spaces `createdAt` a minute apart, so "the latest of a type"
   * doesn't depend on two inserts landing in different milliseconds.
   */
  const upload = async (overrides: Partial<ReturnType<typeof fields>> = {}, options = owner) => {
    const created = await repository.create({ ...fields(), ...overrides }, options);
    const createdAt = new Date(Date.UTC(2026, 10, 27, 8, clock++));
    await testDatabase.database
      .update(applicationDocuments)
      .set({ createdAt })
      .where(eq(applicationDocuments.id, created.id));
    return { ...created, createdAt: createdAt.toISOString() };
  };

  const setStatus = (status: ApplicationStatusEnum) =>
    testDatabase.database.update(applications).set({ status }).where(eq(applications.id, applicationId));

  const check = (id: string, status: 'verified' | 'rejected') =>
    repository.verify(applicationId, id, {
      status,
      remarks: status === 'rejected' ? 'Blurry' : null,
      verifiedBy: staffId,
    });

  const list = (raw: Record<string, string> = {}, ...roles: Parameters<typeof caller>) =>
    rows(
      repository.findAll(
        applicationId,
        applicationDocumentsList.window(
          applicationDocumentsList.schema.parse(raw),
          caller(...(roles.length > 0 ? roles : (['admin'] as const))),
        ),
      ),
    );

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicationDocumentsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    clock = 0;
    ownerId = await seedUser(testDatabase.database);
    staffId = await seedUser(testDatabase.database);
    applicantId = await seedApplicant(testDatabase.database, ownerId);
    applicationId = await seedApplication(testDatabase.database, applicantId);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('saves a pending document and returns all but the storage path', async () => {
    const created = await repository.create(fields(), owner);
    const { path, ...returned } = fields();

    expect(created).toEqual({
      ...returned,
      id: expect.any(String) as unknown,
      status: 'pending',
      remarks: null,
      verifiedBy: null,
      verifiedAt: null,
      deletedAt: null,
      createdAt: expect.any(String) as unknown,
      uploadedAt: created.createdAt,
    });
    await expect(rows(repository.findAll(applicationId, everything()))).resolves.toEqual([created]);
    await expect(repository.findById(applicationId, created.id)).resolves.toEqual({
      record: created,
      access: { ownerId, open: true },
      key: path,
    });
  });

  it('treats a document of another application as missing', async () => {
    const created = await upload();
    const otherId = await seedApplication(testDatabase.database, applicantId, {
      intakeSchoolYear: 2028,
    });

    await expect(repository.findById(otherId, created.id)).resolves.toBeNull();
    await expect(rows(repository.findAll(otherId, everything()))).resolves.toEqual([]);
    await expect(
      repository.verify(otherId, created.id, { status: 'verified', remarks: null, verifiedBy: staffId }),
    ).resolves.toBeNull();
    await expect(repository.delete(otherId, created.id, { requireOpen: false })).resolves.toBe(false);
    await expect(repository.restore(otherId, created.id)).resolves.toBeNull();
    await expect(repository.forceDelete(otherId, created.id)).resolves.toBeNull();
  });

  it("treats a soft-deleted application's documents as missing", async () => {
    const created = await upload();
    await testDatabase.database.update(applications).set({ deletedAt: new Date() });

    await expect(repository.findById(applicationId, created.id)).resolves.toBeNull();
    await expect(repository.findApplicationAccess(applicationId)).resolves.toBeNull();
    await expect(check(created.id, 'verified')).resolves.toBeNull();
    await expect(repository.delete(applicationId, created.id, { requireOpen: false })).resolves.toBe(false);
    await expect(repository.create(fields(), staff)).rejects.toThrow(NotFoundException);
    await expect(repository.delete(applicationId, created.id, { requireOpen: true })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects a value outside an enum', async () => {
    await expect(repository.create({ ...fields(), type: 'unknown' as 'photo' }, owner)).rejects.toMatchObject({
      // invalid_text_representation: the value isn't a label of the enum type.
      cause: { code: '22P02' },
    });
  });

  describe('uploads after submission', () => {
    beforeEach(async () => {
      await setStatus('submitted');
    });

    it('takes a replacement when the latest of the type is rejected', async () => {
      const first = await upload({}, staff);
      await check(first.id, 'rejected');

      const replacement = await upload();

      expect(replacement).toMatchObject({ status: 'pending', uploadedBy: ownerId });
      // The rejected document stays, as history.
      await expect(list()).resolves.toMatchObject([
        { id: first.id, status: 'rejected' },
        { id: replacement.id, status: 'pending' },
      ]);
    });

    it.each(['identification', 'transcript', 'photo'] as const)(
      'takes a missing %s, then refuses another while it is pending or verified',
      async (type) => {
        const pending = await upload({ type });
        await expect(upload({ type })).rejects.toMatchObject({ rule: 'replacement-not-allowed' });

        await check(pending.id, 'verified');
        await expect(upload({ type })).rejects.toMatchObject({ rule: 'replacement-not-allowed' });
      },
    );

    it('refuses a missing optional document', async () => {
      await expect(upload({ type: 'other' })).rejects.toMatchObject({
        rule: 'replacement-not-allowed',
      });
    });

    it('judges by the latest document only, and of that type only', async () => {
      const rejected = await upload({}, staff);
      await check(rejected.id, 'rejected');
      const replacement = await upload();
      await expect(upload()).rejects.toMatchObject({ rule: 'replacement-not-allowed' });

      // A second rejection allows another.
      await check(replacement.id, 'rejected');
      await expect(upload()).resolves.toMatchObject({ status: 'pending' });

      await expect(upload({ type: 'other' })).rejects.toMatchObject({
        rule: 'replacement-not-allowed',
      });
    });

    it("lets a registrar's pending upload block a replacement of its type", async () => {
      const rejected = await upload({}, staff);
      await check(rejected.id, 'rejected');
      await upload({ uploadedBy: staffId }, staff);

      await expect(upload()).rejects.toMatchObject({ rule: 'replacement-not-allowed' });
    });

    it('ignores a soft-deleted document', async () => {
      const rejected = await upload({}, staff);
      await check(rejected.id, 'rejected');
      const pending = await upload({}, staff);
      await repository.delete(applicationId, pending.id, { requireOpen: false });

      await expect(upload()).resolves.toMatchObject({ status: 'pending' });
    });

    it.each(['submitted', 'under-review', 'waitlisted'] as const)(
      'takes any document from the registrar while %s',
      async (status) => {
        await setStatus(status);

        await expect(upload({ uploadedBy: staffId }, staff)).resolves.toMatchObject({
          uploadedBy: staffId,
        });
      },
    );

    it('accepts a replacement while waitlisted', async () => {
      const rejected = await upload({}, staff);
      await check(rejected.id, 'rejected');
      await setStatus('waitlisted');

      await expect(upload()).resolves.toMatchObject({ status: 'pending' });
    });

    it.each(['admitted', 'rejected'] as const)('takes nothing once %s', async (status) => {
      const rejected = await upload({}, staff);
      await check(rejected.id, 'rejected');
      await setStatus(status);

      for (const options of [owner, staff]) {
        await expect(repository.create(fields(), options)).rejects.toMatchObject({
          rule: 'application-decided',
        });
      }
    });
  });

  describe('verify', () => {
    it('stamps the verifier and time, and can be corrected', async () => {
      const created = await upload();

      const rejected = await check(created.id, 'rejected');
      expect(rejected).toMatchObject({
        status: 'rejected',
        remarks: 'Blurry',
        verifiedBy: staffId,
        verifiedAt: expect.any(String) as unknown,
      });

      await expect(check(created.id, 'verified')).resolves.toMatchObject({
        status: 'verified',
        remarks: null,
        verifiedBy: staffId,
      });
    });

    it('returns null for a missing or soft-deleted document', async () => {
      const created = await upload();
      await repository.delete(applicationId, created.id, { requireOpen: false });

      await expect(check(missingId, 'verified')).resolves.toBeNull();
      await expect(check(created.id, 'verified')).resolves.toBeNull();
    });
  });

  it('keeps documents as they are once admitted, except for force delete', async () => {
    const live = await upload();
    const deleted = await upload({ type: 'photo' });
    await repository.delete(applicationId, deleted.id, { requireOpen: false });
    await setStatus('admitted');

    const decided = { rule: 'application-decided' };
    await expect(check(live.id, 'rejected')).rejects.toMatchObject(decided);
    await expect(repository.delete(applicationId, live.id, { requireOpen: false })).rejects.toMatchObject(decided);
    await expect(repository.restore(applicationId, deleted.id)).rejects.toMatchObject(decided);
    await expect(check(missingId, 'verified')).resolves.toBeNull();
    await expect(repository.forceDelete(applicationId, deleted.id)).resolves.toBe('a1b2.pdf');
    await asUser(staffId, () => repository.forceDelete(applicationId, live.id));

    await expect(testDatabase.database.select().from(applicationDocuments)).resolves.toEqual([]);
    const logged = await auditEntries(testDatabase.database);
    expect(logged.at(-1)).toMatchObject({
      subjectId: live.id,
      event: 'force-deleted',
      causerId: staffId,
      properties: { applicationId },
    });
  });

  describe('delete, restore and force delete', () => {
    it('soft deletes, hiding the document unless the list asks for trashed ones', async () => {
      const created = await upload();

      await expect(repository.delete(applicationId, created.id, { requireOpen: true })).resolves.toBe(true);
      await expect(repository.delete(applicationId, created.id, { requireOpen: true })).resolves.toBe(false);

      await expect(repository.findById(applicationId, created.id)).resolves.toBeNull();
      await expect(list()).resolves.toEqual([]);
      await expect(list({ 'filter[trashed]': 'only' })).resolves.toMatchObject([
        { id: created.id, deletedAt: expect.any(String) as unknown },
      ]);
    });

    it("refuses the owner's delete once the application is submitted", async () => {
      const created = await upload();
      await setStatus('submitted');

      await expect(repository.delete(applicationId, created.id, { requireOpen: true })).rejects.toMatchObject({
        rule: 'application-not-draft',
      });
      await expect(repository.delete(applicationId, created.id, { requireOpen: false })).resolves.toBe(true);
    });

    it('restores a deleted document, and leaves a live one as it is', async () => {
      const created = await upload();
      await repository.delete(applicationId, created.id, { requireOpen: false });

      await expect(repository.restore(applicationId, created.id)).resolves.toEqual(created);
      await expect(repository.restore(applicationId, created.id)).resolves.toEqual(created);
      await expect(repository.restore(applicationId, missingId)).resolves.toBeNull();
    });

    it('force deletes only a deleted document, returning its storage key', async () => {
      const created = await upload();

      await expect(repository.forceDelete(applicationId, created.id)).rejects.toMatchObject({
        rule: 'record-not-deleted',
      });

      await repository.delete(applicationId, created.id, { requireOpen: false });
      await expect(repository.forceDelete(applicationId, created.id)).resolves.toBe('a1b2.pdf');
      await expect(repository.forceDelete(applicationId, created.id)).resolves.toBeNull();
      await expect(testDatabase.database.select().from(applicationDocuments)).resolves.toEqual([]);
    });
  });

  it('filters and sorts, oldest first by default', async () => {
    const id = await upload();
    const photo = await upload({ type: 'photo' });
    await check(photo.id, 'verified');

    await expect(list()).resolves.toMatchObject([{ id: id.id }, { id: photo.id }]);
    await expect(list({ sort: '-createdAt' })).resolves.toMatchObject([{ id: photo.id }, { id: id.id }]);
    await expect(list({ 'filter[type]': 'photo' })).resolves.toMatchObject([{ id: photo.id }]);
    await expect(list({ 'filter[status]': 'pending' })).resolves.toMatchObject([{ id: id.id }]);
    // Only those who may restore see deleted documents.
    expect(() => list({ 'filter[trashed]': 'with' }, 'registrar')).toThrow('Validation failed');
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs each write under the document, naming its application, never the path', async () => {
      const created = await asUser(ownerId, () => repository.create(fields(), owner));
      await asUser(staffId, () => check(created.id, 'rejected'));
      await repository.delete(applicationId, created.id, { requireOpen: false });
      await repository.restore(applicationId, created.id);
      await repository.delete(applicationId, created.id, { requireOpen: false });
      await repository.forceDelete(applicationId, created.id);

      const logged = await entries();
      expect(logged.map((entry) => entry.event)).toEqual([
        'created',
        'rejected',
        'deleted',
        'restored',
        'deleted',
        'force-deleted',
      ]);
      expect(logged[0]).toMatchObject({
        subjectType: 'application-document',
        subjectId: created.id,
        causerId: ownerId,
        properties: { applicationId },
      });
      expect(logged[1]).toMatchObject({
        causerId: staffId,
        changes: {
          old: { status: 'pending', remarks: null, verifiedBy: null },
          attributes: { status: 'rejected', remarks: 'Blurry', verifiedBy: staffId },
        },
      });
      expect(logged.every((entry) => entry.properties?.['applicationId'] === applicationId)).toBe(true);
      expect(JSON.stringify(logged)).not.toContain('a1b2.pdf');
    });

    it('logs nothing for a refused upload', async () => {
      await setStatus('admitted');

      await expect(repository.create(fields(), staff)).rejects.toMatchObject({
        rule: 'application-decided',
      });
      await expect(entries()).resolves.toEqual([]);
    });
  });
});
