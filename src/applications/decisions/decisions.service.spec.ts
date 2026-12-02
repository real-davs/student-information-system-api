import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../../users/entities/user.entity.js';
import { listQuery } from '../../../tests/helpers/list.js';
import { StudentsRepository } from '../../students/students.repository.js';
import { ApplicationStatusMailer } from '../application-status/application-status.mailer.js';
import { DecisionPolicy } from './decision.policy.js';
import { DecisionsRepository } from './decisions.repository.js';
import { DecisionsService } from './decisions.service.js';

describe('DecisionsService', () => {
  const repository = { create: vi.fn(), findAll: vi.fn(), findAccess: vi.fn() };
  const students = { findById: vi.fn() };
  const mailer = { decided: vi.fn() };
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
        { provide: ApplicationStatusMailer, useValue: mailer },
        {
          provide: AuthenticationContext,
          useValue: { user: current, requireUser: () => current },
        },
      ],
    }).compile();
    service = moduleRef.get(DecisionsService);
  });

  it('decides as the signed-in user, with no student unless admitting', async () => {
    repository.create.mockResolvedValue({ decision: { id: 'd' }, student: null });

    await expect(service.create('a', { decision: 'waitlisted' })).resolves.toEqual({ id: 'd' });
    expect(repository.create).toHaveBeenCalledWith({
      applicationId: 'a',
      decision: 'waitlisted',
      reason: null,
      decidedBy: 'registrar',
    });
    expect(students.findById).not.toHaveBeenCalled();
    expect(mailer.decided.mock.calls).toEqual([['a', 'waitlisted', null]]);
  });

  it('returns the new student on an admission', async () => {
    repository.create.mockResolvedValue({
      decision: { id: 'd' },
      student: { id: 's', studentNumber: '2027-00001' },
    });
    students.findById.mockResolvedValue({ id: 's' });

    await expect(service.create('a', { decision: 'admitted' })).resolves.toEqual({
      id: 'd',
      student: { id: 's' },
    });
    expect(mailer.decided.mock.calls).toEqual([['a', 'admitted', '2027-00001']]);
  });

  it('emails the admission even when loading the student fails', async () => {
    repository.create.mockResolvedValue({
      decision: { id: 'd' },
      student: { id: 's', studentNumber: '2027-00001' },
    });
    students.findById.mockRejectedValue(new Error('Database down'));

    await expect(service.create('a', { decision: 'admitted' })).rejects.toThrow('Database down');
    expect(mailer.decided).toHaveBeenCalledOnce();
  });

  it('emails nobody when the decision is refused', async () => {
    repository.create.mockRejectedValue(new ConflictException());

    await expect(service.create('a', { decision: 'admitted' })).rejects.toThrow(ConflictException);
    expect(mailer.decided).not.toHaveBeenCalled();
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
    expect(mailer.decided).not.toHaveBeenCalled();
  });
});
