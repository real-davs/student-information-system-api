import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { User } from '../users/entities/user.entity.js';
import type { Applicant } from './entities/applicant.entity.js';
import { listQuery } from '../../tests/helpers/list.js';
import { ApplicantPolicy } from './applicant.policy.js';
import { ApplicantsRepository } from './applicants.repository.js';
import { ApplicantsService } from './applicants.service.js';

describe('ApplicantsService', () => {
  const applicant: Applicant = {
    id: '00000000-0000-4000-8000-000000000001',
    userId: 'owner',
    firstName: 'Maria',
    middleName: 'Santos',
    lastName: 'Dela Cruz',
    suffix: null,
    gender: 'female',
    birthDate: '2008-03-14',
    civilStatus: 'single',
    email: 'maria@example.com',
    contactNumber: '09123456789',
    createdAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    restore: vi.fn(),
    forceDelete: vi.fn(),
  };

  let current: User;
  let service: ApplicantsService;

  const signedInAs = (id: string, ...roles: User['roles']) => {
    current = { id, roles } as User;
  };
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: applicant,
      access: { ownerId: 'owner', open },
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs('owner', 'applicant');

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicantsService,
        ApplicantPolicy,
        { provide: ApplicantsRepository, useValue: repository },
        {
          provide: ConfigService,
          useValue: new ConfigService({ app: { timezone: 'Asia/Manila' } }),
        },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicantsService);
  });

  it('makes the caller the owner of a new profile', async () => {
    const { id: _id, userId: _userId, createdAt: _createdAt, deletedAt: _deletedAt, ...input } = applicant;
    repository.create.mockResolvedValue(applicant);

    await expect(service.create(input)).resolves.toBe(applicant);
    expect(repository.create).toHaveBeenCalledWith({
      ...input,
      userId: 'owner',
    });
  });

  describe('birth date', () => {
    const { id: _id, userId: _userId, createdAt: _createdAt, deletedAt: _deletedAt, ...input } = applicant;
    const refusal = {
      status: 422,
      response: {
        message: 'Validation failed',
        errors: [{ path: 'birthDate', message: 'The birth date must be before today' }],
      },
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      // Just before and at midnight in Manila, which is 16:00 UTC.
      ['2026-06-14T15:59:59.999Z', '2026-06-13', '2026-06-14'],
      ['2026-06-14T16:00:00.000Z', '2026-06-14', '2026-06-15'],
    ])('at %s takes %s and refuses %s', async (now, yesterday, today) => {
      vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
      stored();
      repository.create.mockResolvedValue(applicant);
      repository.update.mockResolvedValue(applicant);

      await expect(service.create({ ...input, birthDate: yesterday })).resolves.toBe(applicant);
      await expect(service.update('a', { birthDate: yesterday })).resolves.toBe(applicant);
      for (const birthDate of [today, '2027-01-01']) {
        await expect(service.create({ ...input, birthDate })).rejects.toMatchObject(refusal);
        await expect(service.update('a', { birthDate })).rejects.toMatchObject(refusal);
      }
      expect(repository.create).toHaveBeenCalledTimes(1);
      expect(repository.update).toHaveBeenCalledTimes(1);
    });

    it("doesn't reveal someone else's profile", async () => {
      stored();
      signedInAs('other', 'applicant');

      await expect(service.update('a', { birthDate: '2999-01-01' })).rejects.toThrow(NotFoundException);
    });
  });

  it("lists the applicant's own, or everyone's for staff", async () => {
    await service.findAll(listQuery());
    signedInAs('boss', 'admin');
    await service.findAll(listQuery());

    expect(repository.findAll.mock.calls.map(([, ownerId]): unknown => ownerId)).toEqual(['owner', undefined]);
  });

  it('returns a visible applicant', async () => {
    stored();

    await expect(service.findOne(applicant.id)).resolves.toBe(applicant);
  });

  it("hides another user's profile as not found", async () => {
    stored();
    signedInAs('other', 'applicant');

    await expect(service.findOne('a')).rejects.toThrow(NotFoundException);
    await expect(service.update('a', {})).rejects.toThrow(NotFoundException);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("forbids writes a registrar or a locked owner can't make", async () => {
    stored(false);

    for (const roles of [['applicant'], ['registrar']] as User['roles'][]) {
      signedInAs(roles[0] === 'applicant' ? 'owner' : 'staff', ...roles);

      await expect(service.update('a', {})).rejects.toMatchObject({
        reason: 'forbidden',
      });
    }
  });

  it('requires an unlocked profile of everyone but admins', async () => {
    stored();
    repository.update.mockResolvedValue(applicant);

    await service.update(applicant.id, { firstName: 'Ana' });
    signedInAs('boss', 'admin');
    await service.update(applicant.id, { firstName: 'Eva' });

    expect(repository.update.mock.calls.map(([, options]): unknown => options)).toEqual([
      { requireOpen: true },
      { requireOpen: false },
    ]);
  });

  it('deletes, restores and force deletes, with a 404 for a missing applicant', async () => {
    repository.delete.mockResolvedValueOnce(true);
    repository.restore.mockResolvedValueOnce(applicant);
    repository.forceDelete.mockResolvedValueOnce(true);

    await expect(service.remove(applicant.id)).resolves.toBeUndefined();
    await expect(service.restore(applicant.id)).resolves.toBe(applicant);
    await expect(service.forceDelete(applicant.id)).resolves.toBeUndefined();

    repository.delete.mockResolvedValueOnce(false);
    repository.restore.mockResolvedValueOnce(null);
    repository.forceDelete.mockResolvedValueOnce(false);

    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
    await expect(service.restore('missing')).rejects.toThrow(NotFoundException);
    await expect(service.forceDelete('missing')).rejects.toThrow(NotFoundException);
  });

  it('throws NotFoundException for a missing applicant', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });
});
