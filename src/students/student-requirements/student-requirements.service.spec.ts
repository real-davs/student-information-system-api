import type { StoredUpload } from '@nestjs/storage';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { caller, listQuery } from '../../../tests/helpers/list.js';
import { StoredFiles } from '../../files/stored-files.service.js';
import { StudentRequirementsRepository } from './student-requirements.repository.js';
import { StudentRequirementsService } from './student-requirements.service.js';

describe('StudentRequirementsService', () => {
  const repository = {
    studentExists: vi.fn(),
    findAll: vi.fn(),
    sync: vi.fn(),
    createUpload: vi.fn(),
    createReview: vi.fn(),
    findUploadFile: vi.fn(),
  };
  const files = { remove: vi.fn(), downloadLink: vi.fn() };
  const file = {
    originalname: 'form.pdf',
    key: 'requirement-uploads/a1b2.pdf',
    contentType: 'application/pdf',
    size: 2048,
  } as StoredUpload;
  const registrar = caller('registrar');
  let service: StudentRequirementsService;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        StudentRequirementsService,
        { provide: StudentRequirementsRepository, useValue: repository },
        { provide: StoredFiles, useValue: files },
      ],
    }).compile();
    service = moduleRef.get(StudentRequirementsService);
  });

  it('keeps the file of a saved upload', async () => {
    repository.createUpload.mockResolvedValue({ id: 'u1' });

    await expect(service.upload('s1', 'r1', file, registrar)).resolves.toEqual({ id: 'u1' });
    expect(repository.createUpload).toHaveBeenCalledWith({
      studentId: 's1',
      studentRequirementId: 'r1',
      originalName: 'form.pdf',
      path: file.key,
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy: registrar.id,
    });
    expect(files.remove).not.toHaveBeenCalled();
  });

  it('removes the file when the row is missing or the save fails', async () => {
    repository.createUpload.mockResolvedValueOnce(null);
    await expect(service.upload('s1', 'r1', file, registrar)).rejects.toThrow(NotFoundException);

    repository.createUpload.mockRejectedValueOnce(new Error('Failed.'));
    await expect(service.upload('s1', 'r1', file, registrar)).rejects.toThrow('Failed.');

    expect(files.remove.mock.calls).toEqual([[file.key], [file.key]]);
  });

  it('links to the file under its original name', async () => {
    repository.findUploadFile.mockResolvedValueOnce({ key: 'k', originalName: 'form.pdf' });
    files.downloadLink.mockResolvedValue({ url: 'https://example.com' });

    await expect(service.download('s1', 'r1', 'u1')).resolves.toEqual({
      url: 'https://example.com',
    });
    expect(files.downloadLink).toHaveBeenCalledWith('k', 'form.pdf');

    repository.findUploadFile.mockResolvedValueOnce(null);
    await expect(service.download('s1', 'r1', 'u1')).rejects.toThrow(NotFoundException);
  });

  it('is a 404 when the student or row is missing', async () => {
    repository.studentExists.mockResolvedValue(false);
    repository.sync.mockResolvedValue(null);
    repository.createReview.mockResolvedValue(null);

    await expect(service.findAll('s1', listQuery(), registrar)).rejects.toThrow(NotFoundException);
    await expect(service.sync('s1')).rejects.toThrow(NotFoundException);
    await expect(service.review('s1', 'r1', { decision: 'approved' }, registrar)).rejects.toThrow(NotFoundException);
  });
});
