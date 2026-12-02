import { AuthenticationContext } from '@nestjs/authentication';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../../users/entities/user.entity.js';
import { listQuery } from '../../../tests/helpers/list.js';
import { EvaluationNotesRepository } from './evaluation-notes.repository.js';
import { EvaluationNotesService } from './evaluation-notes.service.js';

describe('EvaluationNotesService', () => {
  const applicationId = '00000000-0000-4000-8000-000000000002';
  const repository = { create: vi.fn(), findAll: vi.fn(), applicationExists: vi.fn() };
  const current = { id: 'registrar', roles: ['registrar'] } as User;
  let service: EvaluationNotesService;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        EvaluationNotesService,
        { provide: EvaluationNotesRepository, useValue: repository },
        { provide: AuthenticationContext, useValue: { requireUser: () => current } },
      ],
    }).compile();

    service = moduleRef.get(EvaluationNotesService);
  });

  it('writes the note as the signed-in user', async () => {
    await service.create(applicationId, { body: 'Interviewed.' });

    expect(repository.create).toHaveBeenCalledWith({
      applicationId,
      authorId: 'registrar',
      body: 'Interviewed.',
    });
  });

  it('lists the notes of an existing application', async () => {
    repository.applicationExists.mockResolvedValue(true);
    repository.findAll.mockResolvedValue({ data: [] });

    await service.findAll(applicationId, listQuery());

    expect(repository.findAll).toHaveBeenCalledWith(applicationId, expect.anything());
  });

  it('is a 404 for a missing application', async () => {
    repository.applicationExists.mockResolvedValue(false);

    await expect(service.findAll(applicationId, listQuery())).rejects.toThrow(NotFoundException);
    expect(repository.findAll).not.toHaveBeenCalled();
  });
});
