import type { StoredUpload } from '@nestjs/storage';
import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApplicationDocumentsController } from './application-documents.controller.js';
import { ApplicationDocumentsService } from './application-documents.service.js';

describe('ApplicationDocumentsController', () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    download: vi.fn(),
    verify: vi.fn(),
    remove: vi.fn(),
    restore: vi.fn(),
    forceDelete: vi.fn(),
  };

  let controller: ApplicationDocumentsController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [ApplicationDocumentsController],
      providers: [{ provide: ApplicationDocumentsService, useValue: service }],
    }).compile();

    controller = moduleRef.get(ApplicationDocumentsController);
  });

  it('passes the application, the form fields and the uploaded file to the service', async () => {
    const file = { key: 'a1b2.pdf' } as StoredUpload;

    await controller.create('p1', { type: 'identification' }, file);

    expect(service.create).toHaveBeenCalledWith('p1', { type: 'identification' }, file);
  });

  it('rejects a request without a file', () => {
    expect(() => controller.create('p1', { type: 'identification' }, undefined)).toThrow(BadRequestException);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('passes the application to the list', async () => {
    const query = {} as never;
    await controller.findAll('p1', query);

    expect(service.findAll).toHaveBeenCalledWith('p1', query);
  });

  it.each(['findOne', 'download', 'remove', 'restore', 'forceDelete'] as const)(
    'passes the application and document ids to %s',
    async (method) => {
      await controller[method]('p1', 'd1');

      expect(service[method]).toHaveBeenCalledWith('p1', 'd1');
    },
  );

  it('passes the check to verify', async () => {
    const dto = { status: 'rejected' as const, remarks: 'Blurry' };
    await controller.verify('p1', 'd1', dto);

    expect(service.verify).toHaveBeenCalledWith('p1', 'd1', dto);
  });
});
