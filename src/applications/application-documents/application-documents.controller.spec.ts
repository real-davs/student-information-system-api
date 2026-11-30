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
    update: vi.fn(),
    remove: vi.fn(),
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

  it('passes the form fields and the uploaded file to the service', async () => {
    const dto = {
      applicationId: 'p1',
      type: 'identification',
      remarks: null,
    } as const;
    const file = { key: 'a1b2.pdf' } as StoredUpload;

    await controller.create(dto, file);

    expect(service.create).toHaveBeenCalledWith(dto, file);
  });

  it('rejects a request without a file', async () => {
    expect(() => controller.create({ applicationId: 'p1', type: 'identification', remarks: null }, undefined)).toThrow(
      BadRequestException,
    );
    expect(service.create).not.toHaveBeenCalled();
  });

  it('delegates findAll to the service', async () => {
    await controller.findAll({} as never);

    expect(service.findAll).toHaveBeenCalledOnce();
  });

  it('delegates findOne with the id', async () => {
    await controller.findOne('d1');

    expect(service.findOne).toHaveBeenCalledWith('d1');
  });

  it('delegates update with the id from the route', async () => {
    const dto = { type: 'photo' as const, remarks: 'blurry' };
    await controller.update('d1', dto);

    expect(service.update).toHaveBeenCalledWith('d1', dto);
  });

  it('delegates remove with the id', async () => {
    await controller.remove('d1');

    expect(service.remove).toHaveBeenCalledWith('d1');
  });

  it('delegates download with the id', async () => {
    await controller.download('d1');

    expect(service.download).toHaveBeenCalledWith('d1');
  });
});
