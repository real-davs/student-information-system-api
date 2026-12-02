import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../../users/entities/user.entity.js';
import { listQuery } from '../../../tests/helpers/list.js';
import { StudentsRepository } from '../../students/students.repository.js';
import { DecisionPolicy } from './decision.policy.js';
import { DecisionsRepository } from './decisions.repository.js';
import { DecisionsService } from './decisions.service.js';

describe('DecisionsService', () => {
  const repository = { create: vi.fn(), findAll: vi.fn(), findAccess: vi.fn() };
  const students = { findById: vi.fn() };
  const current = { id: 'registrar', roles: ['registrar'] } as User;
  let service: DecisionsService;

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.findAccess.mockResolvedValue({ ownerId: 'owner' });

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        DecisionsService,
        DecisionPolicy,
        { provide: DecisionsRepository, useValue: repository },
        { provide: StudentsRepository, useValue: students },
        {
          provide: AuthenticationContext,
          useValue: { user: current, requireUser: () => current },
        },
      ],
    }).compile();
    service = moduleRef.get(DecisionsService);
  });

  it('decides as the signed-in user, with no student unless admitting', async () => {
    repository.create.mockResolvedValue({ decision: { id: 'd' }, studentId: null });

    await expect(service.create('a', { decision: 'waitlisted' })).resolves.toEqual({ id: 'd' });
    expect(repository.create).toHaveBeenCalledWith({
      applicationId: 'a',
      decision: 'waitlisted',
      reason: null,
      decidedBy: 'registrar',
    });
    expect(students.findById).not.toHaveBeenCalled();
  });

  it('returns the new student on an admission', async () => {
    repository.create.mockResolvedValue({ decision: { id: 'd' }, studentId: 's' });
    students.findById.mockResolvedValue({ id: 's' });

    await expect(service.create('a', { decision: 'admitted' })).resolves.toEqual({
      id: 'd',
      student: { id: 's' },
    });
  });

  it("refuses the caller's own application", async () => {
    repository.findAccess.mockResolvedValue({ ownerId: 'registrar' });

    await expect(service.create('a', { decision: 'admitted' })).rejects.toMatchObject({
      reason: 'forbidden',
      ability: 'decide',
    });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('is a 404 for a missing application', async () => {
    repository.findAccess.mockResolvedValue(null);

    await expect(service.create('a', { decision: 'admitted' })).rejects.toThrow(NotFoundException);
    await expect(service.findAll('a', listQuery())).rejects.toThrow(NotFoundException);
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.findAll).not.toHaveBeenCalled();
  });

  it('is a 404 when the application is deleted before the write', async () => {
    repository.create.mockResolvedValue(null);

    await expect(service.create('a', { decision: 'admitted' })).rejects.toThrow(NotFoundException);
  });
});
