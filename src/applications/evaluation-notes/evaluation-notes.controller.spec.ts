import { Test } from '@nestjs/testing';
import { EvaluationNotesController } from './evaluation-notes.controller.js';
import { EvaluationNotesService } from './evaluation-notes.service.js';

describe('EvaluationNotesController', () => {
  const service = { create: vi.fn(), findAll: vi.fn() };
  let controller: EvaluationNotesController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [EvaluationNotesController],
      providers: [{ provide: EvaluationNotesService, useValue: service }],
    }).compile();

    controller = moduleRef.get(EvaluationNotesController);
  });

  it('passes the application and the body to the service', async () => {
    await controller.create('p1', { body: 'Interviewed.' });

    expect(service.create).toHaveBeenCalledWith('p1', { body: 'Interviewed.' });
  });

  it('passes the application to the list', async () => {
    const query = {} as never;
    await controller.findAll('p1', query);

    expect(service.findAll).toHaveBeenCalledWith('p1', query);
  });
});
