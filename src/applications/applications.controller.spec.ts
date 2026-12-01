import { Test } from '@nestjs/testing';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';

describe('ApplicationsController', () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  let controller: ApplicationsController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [ApplicationsController],
      providers: [{ provide: ApplicationsService, useValue: service }],
    }).compile();

    controller = moduleRef.get(ApplicationsController);
  });

  it('delegates create to the service', async () => {
    const dto = {} as never;
    await controller.create(dto);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('delegates findAll to the service', async () => {
    await controller.findAll({} as never);

    expect(service.findAll).toHaveBeenCalledOnce();
  });

  it('delegates findOne with the id', async () => {
    const query = { include: [] };
    await controller.findOne('a1', query);

    expect(service.findOne).toHaveBeenCalledWith('a1', query);
  });

  it('delegates update with the id and body', async () => {
    const dto = { lastCompletedStep: 2 };
    await controller.update('a1', dto);

    expect(service.update).toHaveBeenCalledWith('a1', dto);
  });

  it('delegates remove with the id', async () => {
    await controller.remove('a1');

    expect(service.remove).toHaveBeenCalledWith('a1');
  });
});
