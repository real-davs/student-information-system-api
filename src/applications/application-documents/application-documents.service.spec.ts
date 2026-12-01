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
  const document: ApplicationDocument = {
    id: '00000000-0000-4000-8000-000000000003',
    applicationId: '00000000-0000-4000-8000-000000000002',
    type: 'identification',
    originalName: 'id.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    status: 'pending',
    verifiedAt: null,
    remarks: null,
    uploadedAt: '2026-11-27T08:00:00.000Z',
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    findApplicationAccess: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const files = { remove: vi.fn(), downloadLink: vi.fn() };

  const input = {
    applicationId: document.applicationId,
    type: 'identification' as const,
    remarks: null,
  };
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

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stores the uploaded file as a pending document and keeps it', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T08:00:00.000Z'));
    repository.create.mockResolvedValue(document);

    await expect(service.create(input, file)).resolves.toBe(document);

    expect(repository.create).toHaveBeenCalledWith({
      ...input,
      originalName: 'id.pdf',
      path: 'a1b2.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      status: 'pending',
      uploadedAt: '2026-11-27T08:00:00.000Z',
    });
    expect(files.remove).not.toHaveBeenCalled();
  });

  it.each([
    ['the application is missing', null, 'owner', NotFoundException],
    ["it's someone else's", access(), 'other', NotFoundException],
  ])('deletes the upload when %s', async (_case, found, userId, expected) => {
    repository.findApplicationAccess.mockResolvedValue(found);
    signedInAs(userId, 'applicant');

    await expect(service.create(input, file)).rejects.toThrow(expected);

    expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('deletes the upload when attaching is forbidden', async () => {
    repository.findApplicationAccess.mockResolvedValue(access(false));

    await expect(service.create(input, file)).rejects.toMatchObject({
      reason: 'forbidden',
      ability: 'attach',
    });
    expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
  });

  it('deletes the upload when the insert fails', async () => {
    repository.create.mockRejectedValue(new ConflictException('submitted'));

    await expect(service.create(input, file)).rejects.toThrow('submitted');
    expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');
  });

  it("limits an applicant's list to their own", async () => {
    await service.findAll(listQuery());
    signedInAs('staff', 'registrar');
    await service.findAll(listQuery());

    expect(repository.findAll.mock.calls.map(([, ownerId]): unknown => ownerId)).toEqual(['owner', undefined]);
  });

  it("hides another user's document as not found", async () => {
    stored();
    signedInAs('other', 'applicant');

    await expect(service.findOne('d')).rejects.toThrow(NotFoundException);
    await expect(service.update('d', { type: 'photo', remarks: 'x' })).rejects.toThrow(NotFoundException);
    await expect(service.remove('d')).rejects.toThrow(NotFoundException);
  });

  it('forbids a registrar from changing a document', async () => {
    stored();
    signedInAs('staff', 'registrar');

    await expect(service.findOne('d')).resolves.toBe(document);
    await expect(service.remove('d')).rejects.toMatchObject({
      reason: 'forbidden',
    });
  });

  it("requires a draft for the owner's writes", async () => {
    stored();
    repository.update.mockResolvedValue(document);
    repository.delete.mockResolvedValue('a1b2.pdf');

    await service.update('d', { type: 'photo', remarks: 'blurry' });
    await service.remove('d');

    expect(repository.update).toHaveBeenCalledWith(
      { id: 'd', type: 'photo', remarks: 'blurry' },
      { requireOpen: true },
    );
    expect(repository.delete).toHaveBeenCalledWith('d', { requireOpen: true });
  });

  it('removes the file once the row is deleted, and only then', async () => {
    stored();
    repository.delete.mockResolvedValueOnce('a1b2.pdf');

    await service.remove('d');
    expect(files.remove).toHaveBeenCalledWith('a1b2.pdf');

    files.remove.mockClear();
    repository.delete.mockResolvedValueOnce(null);
    await expect(service.remove('d')).rejects.toThrow(NotFoundException);
    repository.delete.mockRejectedValueOnce(new ConflictException('submitted'));
    await expect(service.remove('d')).rejects.toThrow('submitted');
    expect(files.remove).not.toHaveBeenCalled();
  });

  it('links to the file for whoever may see the document', async () => {
    stored();
    files.downloadLink.mockResolvedValue({ url: 'https://files/x' });

    await expect(service.download('d')).resolves.toEqual({ url: 'https://files/x' });
    expect(files.downloadLink).toHaveBeenCalledWith('a1b2.pdf', 'id.pdf');

    files.downloadLink.mockClear();
    signedInAs('other', 'applicant');
    await expect(service.download('d')).rejects.toThrow(NotFoundException);
    signedInAs('staff', 'registrar');
    await expect(service.download('d')).resolves.toEqual({ url: 'https://files/x' });
  });
});
