import type { StoredUpload } from '@nestjs/storage';
import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../../users/entities/user.entity.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { listQuery } from '../../../tests/helpers/list.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { ApplicationDocumentPolicy } from './application-document.policy.js';
import { ApplicationDocumentsRepository } from './application-documents.repository.js';
import { ApplicationDocumentsService } from './application-documents.service.js';

describe('ApplicationDocumentsService', () => {
  const applicationId = '00000000-0000-4000-8000-000000000002';
  const document: ApplicationDocument = {
    id: '00000000-0000-4000-8000-000000000003',
    applicationId,
    type: 'identification',
    originalName: 'id.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    status: 'pending',
    remarks: null,
    verifiedBy: null,
    verifiedAt: null,
    uploadedBy: 'owner',
    uploadedAt: '2026-11-27T08:00:00.000Z',
    deletedAt: null,
    createdAt: '2026-11-27T08:00:00.000Z',
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    findApplicationAccess: vi.fn(),
    verify: vi.fn(),
    delete: vi.fn(),
    restore: vi.fn(),
    forceDelete: vi.fn(),
  };
  const files = { remove: vi.fn(), downloadLink: vi.fn() };

  const file = {
    originalname: 'id.pdf',
    key: 'a1b2.pdf',
    contentType: 'application/pdf',
    size: 2048,
  } as StoredUpload;

  let current: User;
  let service: ApplicationDocumentsService;

  const signedInAs = (id: string, ...roles: User['roles']) => {
    current = { id, roles } as User;
  };
  const access = (open = true) => ({ ownerId: 'owner', open });
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: document,
      access: access(open),
      key: 'a1b2.pdf',
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs('owner', 'applicant');
    repository.findApplicationAccess.mockResolvedValue(access());

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicationDocumentsService,
        ApplicationDocumentPolicy,
        { provide: ApplicationDocumentsRepository, useValue: repository },
        { provide: StoredFiles, useValue: files },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicationDocumentsService);
  });

  describe('create', () => {
    const fields = {
      applicationId,
      type: 'identification',
      originalName: 'id.pdf',
      path: 'a1b2.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
    };

    it("stores the owner's upload, as a replacement only once submitted", async () => {
      repository.create.mockResolvedValue(document);

      await expect(service.create(applicationId, { type: 'identification' }, file)).resolves.toBe(document);

      expect(repository.create).toHaveBeenCalledWith({ ...fields, uploadedBy: 'owner' }, { replacementOnly: true });
      expect(files.remove).not.toHaveBeenCalled();
    });

    it('records the registrar as the uploader of any document', async () => {
      signedInAs('staff', 'registrar');
      repository.findApplicationAccess.mockResolvedValue(access(false));

      await service.create(applicationId, { type: 'identification' }, file);

      expect(repository.create).toHaveBeenCalledWith({ ...fields, uploadedBy: 'staff' }, { replacementOnly: false });
    });

    it.each([
      ['the application is missing', null, 'owner', NotFoundException],
      ["it's someone else's", access(), 'other', NotFoundException],
    ])('deletes the upload when %s', async (_case, found, userId, expected) => {
      repository.findApplicationAccess.mockResolvedValue(found);
      signedInAs(userId, 'applicant');

      await expect(service.create(applicationId, { type: 'photo' }, file)).rejects.toThrow(expected);

      expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('deletes the upload when attaching is forbidden', async () => {
      signedInAs('a', 'admin');

      await expect(service.create(applicationId, { type: 'photo' }, file)).rejects.toMatchObject({
        reason: 'forbidden',
        ability: 'attach',
      });
      expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
    });

    it('deletes the upload when the insert is refused', async () => {
      repository.create.mockRejectedValue(new ConflictException('replacement-not-allowed'));

      await expect(service.create(applicationId, { type: 'photo' }, file)).rejects.toThrow('replacement-not-allowed');
      expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
    });
  });

  it("lists an application's documents for whoever may see it", async () => {
    await service.findAll(applicationId, listQuery());
    expect(repository.findAll).toHaveBeenCalledWith(applicationId, expect.anything());

    signedInAs('other', 'applicant');
    await expect(service.findAll(applicationId, listQuery())).rejects.toThrow(NotFoundException);
    repository.findApplicationAccess.mockResolvedValue(null);
    signedInAs('staff', 'registrar');
    await expect(service.findAll(applicationId, listQuery())).rejects.toThrow(NotFoundException);
  });

  it("hides another user's document as not found", async () => {
    stored();
    signedInAs('other', 'applicant');

    await expect(service.findOne(applicationId, 'd')).rejects.toThrow(NotFoundException);
    await expect(service.download(applicationId, 'd')).rejects.toThrow(NotFoundException);
    await expect(service.remove(applicationId, 'd')).rejects.toThrow(NotFoundException);
    expect(repository.findById).toHaveBeenCalledWith(applicationId, 'd');
  });

  describe('remove', () => {
    it("soft deletes the owner's draft document, keeping the file", async () => {
      stored();
      repository.delete.mockResolvedValue(true);

      await service.remove(applicationId, 'd');

      expect(repository.delete).toHaveBeenCalledWith(applicationId, 'd', { requireOpen: true });
      expect(files.remove).not.toHaveBeenCalled();
    });

    it('forbids the owner once submitted, and the registrar always', async () => {
      stored(false);
      await expect(service.remove(applicationId, 'd')).rejects.toMatchObject({
        reason: 'forbidden',
      });

      stored();
      signedInAs('staff', 'registrar');
      await expect(service.remove(applicationId, 'd')).rejects.toMatchObject({
        reason: 'forbidden',
      });
      expect(repository.delete).not.toHaveBeenCalled();
    });

    it('lets an admin delete any, without the draft check', async () => {
      stored(false);
      signedInAs('a', 'admin');
      repository.delete.mockResolvedValue(true);

      await service.remove(applicationId, 'd');
      expect(repository.delete).toHaveBeenCalledWith(applicationId, 'd', { requireOpen: false });

      repository.delete.mockResolvedValue(false);
      await expect(service.remove(applicationId, 'd')).rejects.toThrow(NotFoundException);
    });
  });

  it('removes the file after a force delete, and only then', async () => {
    repository.forceDelete.mockResolvedValueOnce('a1b2.pdf');
    await service.forceDelete(applicationId, 'd');
    expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');

    files.remove.mockClear();
    repository.forceDelete.mockResolvedValueOnce(null);
    await expect(service.forceDelete(applicationId, 'd')).rejects.toThrow(NotFoundException);
    repository.forceDelete.mockRejectedValueOnce(new ConflictException('record-not-deleted'));
    await expect(service.forceDelete(applicationId, 'd')).rejects.toThrow('record-not-deleted');
    expect(files.remove).not.toHaveBeenCalled();
  });

  it('restores, or answers 404', async () => {
    repository.restore.mockResolvedValueOnce(document);
    await expect(service.restore(applicationId, 'd')).resolves.toBe(document);

    repository.restore.mockResolvedValueOnce(null);
    await expect(service.restore(applicationId, 'd')).rejects.toThrow(NotFoundException);
  });

  describe('verify', () => {
    it('records the registrar as the verifier', async () => {
      stored(false);
      signedInAs('staff', 'registrar');
      repository.verify.mockResolvedValue(document);

      await service.verify(applicationId, 'd', { status: 'verified' });
      await service.verify(applicationId, 'd', { status: 'rejected', remarks: 'Blurry' });

      expect(repository.verify.mock.calls).toEqual([
        [applicationId, 'd', { status: 'verified', remarks: null, verifiedBy: 'staff' }],
        [applicationId, 'd', { status: 'rejected', remarks: 'Blurry', verifiedBy: 'staff' }],
      ]);
    });

    it("forbids checking your own application's documents", async () => {
      stored(false);
      signedInAs('owner', 'registrar', 'applicant');

      await expect(service.verify(applicationId, 'd', { status: 'verified' })).rejects.toMatchObject({
        reason: 'forbidden',
        ability: 'verify',
      });
      expect(repository.verify).not.toHaveBeenCalled();
    });
  });

  it('links to the file for whoever may see the document', async () => {
    stored();
    files.downloadLink.mockResolvedValue({ url: 'https://files/x' });

    await expect(service.download(applicationId, 'd')).resolves.toEqual({ url: 'https://files/x' });
    expect(files.downloadLink).toHaveBeenCalledWith('a1b2.pdf', 'id.pdf');

    signedInAs('staff', 'registrar');
    await expect(service.download(applicationId, 'd')).resolves.toEqual({ url: 'https://files/x' });
  });
});
