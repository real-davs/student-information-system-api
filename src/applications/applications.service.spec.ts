import { AuthenticationContext } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../users/entities/user.entity.js';
import type { Application } from './entities/application.entity.js';
import { listQuery } from '../../tests/helpers/list.js';
import { ApplicationStatusMailer } from './application-status/application-status.mailer.js';
import { ApplicationPolicy } from './application.policy.js';
import { ApplicationsRepository } from './applications.repository.js';
import { ApplicationsService } from './applications.service.js';

describe('ApplicationsService', () => {
  const application: Application = {
    id: '00000000-0000-4000-8000-000000000002',
    applicantId: '00000000-0000-4000-8000-000000000001',
    courseId: '00000000-0000-4000-8000-000000000003',
    intakeSchoolYear: 2027,
    status: 'draft',
    lastCompletedStep: 1,
    submittedAt: null,
    consentGivenAt: null,
    createdBy: 'owner',
    createdAt: '2026-11-28T08:00:00.000Z',
    deletedAt: null,
  };
  const input = {
    courseId: application.courseId,
    intakeSchoolYear: 2027,
    lastCompletedStep: 1,
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    findApplicantId: vi.fn(),
    update: vi.fn(),
    submit: vi.fn(),
    startReview: vi.fn(),
    delete: vi.fn(),
    restore: vi.fn(),
    forceDelete: vi.fn(),
  };
  const mailer = { submitted: vi.fn(), reviewStarted: vi.fn() };
  const noInclude = { include: [] };

  let current: User;
  let service: ApplicationsService;

  const signedInAs = (id: string, ...roles: User['roles']) => {
    current = { id, roles } as User;
  };
  /** The record as the repository finds it, owned by `owner`. */
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: application,
      access: { ownerId: 'owner', open },
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs('owner', 'applicant');

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicationsService,
        ApplicationPolicy,
        { provide: ApplicationsRepository, useValue: repository },
        { provide: ApplicationStatusMailer, useValue: mailer },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicationsService);
  });

  it("creates under the caller's own profile, whatever applicant they name", async () => {
    repository.findApplicantId.mockResolvedValue(application.applicantId);

    await service.create({ ...input, applicantId: 'someone-else' });

    expect(repository.findApplicantId).toHaveBeenCalledWith('owner');
    expect(repository.create).toHaveBeenCalledWith(
      { ...input, applicantId: application.applicantId, createdBy: 'owner' },
      { namedApplicant: false },
    );
  });

  it('lets a registrar create for the applicant they name', async () => {
    signedInAs('staff', 'registrar');

    await service.create({ ...input, applicantId: application.applicantId });

    expect(repository.findApplicantId).not.toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledWith(
      { ...input, applicantId: application.applicantId, createdBy: 'staff' },
      { namedApplicant: true },
    );
  });

  it('asks a registrar who is no applicant to name one', async () => {
    signedInAs('staff', 'registrar');

    await expect(service.create(input)).rejects.toMatchObject({ status: 422 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('asks for a profile before the first application', async () => {
    repository.findApplicantId.mockResolvedValue(null);

    await expect(service.create(input)).rejects.toThrow(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("limits an applicant's list to their own, but not a registrar's", async () => {
    await service.findAll(listQuery());
    signedInAs('staff', 'registrar');
    await service.findAll(listQuery());

    expect(repository.findAll.mock.calls.map(([, scope]): unknown => scope)).toEqual([
      { ownerId: 'owner', activeCoursesOnly: true },
      { ownerId: undefined, activeCoursesOnly: false },
    ]);
  });

  it("hides another applicant's application as not found", async () => {
    stored();
    signedInAs('other', 'applicant');

    for (const attempt of [
      () => service.findOne('a', noInclude),
      () => service.update('a', {}),
      () => service.submit('a'),
      () => service.startReview('a'),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundException);
    }
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.submit).not.toHaveBeenCalled();
    expect(repository.startReview).not.toHaveBeenCalled();
    expect(mailer.submitted).not.toHaveBeenCalled();
    expect(mailer.reviewStarted).not.toHaveBeenCalled();
  });

  it("makes only the owner's writes depend on the draft", async () => {
    // Submitted already: the repository answers that with a 409, not a 403.
    stored(false);
    repository.update.mockResolvedValue(application);

    await service.update('a', { lastCompletedStep: 2 });
    signedInAs('boss', 'admin');
    await service.update('a', { lastCompletedStep: 2 });

    expect(repository.update.mock.calls.map(([, options]): unknown => options)).toEqual([
      { requireOpen: true },
      { requireOpen: false },
    ]);
  });

  it("forbids a registrar from changing an applicant's draft", async () => {
    stored();
    signedInAs('staff', 'registrar');

    await expect(service.update('a', {})).rejects.toMatchObject({
      reason: 'forbidden',
      ability: 'update',
    });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('lets only the owner submit', async () => {
    stored();
    repository.submit.mockResolvedValue(application);

    await expect(service.submit('a')).resolves.toBe(application);

    signedInAs('boss', 'admin', 'applicant');
    await expect(service.submit('a')).rejects.toMatchObject({
      reason: 'forbidden',
      ability: 'submit',
    });
    expect(mailer.submitted.mock.calls).toEqual([['a']]);
  });

  it.each(['registrar', 'admin'] as const)('lets a %s review others, but not themselves', async (staff) => {
    stored(false);
    repository.startReview.mockResolvedValue(application);

    signedInAs('owner', 'applicant', staff);
    await expect(service.startReview('a')).rejects.toMatchObject({ reason: 'forbidden' });
    expect(repository.startReview).not.toHaveBeenCalled();
    expect(mailer.reviewStarted).not.toHaveBeenCalled();

    signedInAs('someone-else', staff);
    await service.startReview('a');
    expect(repository.startReview).toHaveBeenCalledWith('a');
    expect(mailer.reviewStarted.mock.calls).toEqual([['a']]);
  });

  it('emails nobody when the write is refused', async () => {
    stored();
    signedInAs('owner', 'applicant');
    repository.submit.mockRejectedValueOnce(new ConflictException());
    await expect(service.submit('a')).rejects.toThrow(ConflictException);
    repository.submit.mockResolvedValueOnce(null);
    await expect(service.submit('a')).rejects.toThrow(NotFoundException);

    signedInAs('someone-else', 'registrar');
    repository.startReview.mockRejectedValueOnce(new ConflictException());
    await expect(service.startReview('a')).rejects.toThrow(ConflictException);
    repository.startReview.mockResolvedValueOnce(null);
    await expect(service.startReview('a')).rejects.toThrow(NotFoundException);

    expect(mailer.submitted).not.toHaveBeenCalled();
    expect(mailer.reviewStarted).not.toHaveBeenCalled();
  });

  it('answers 404 when there is no such application', async () => {
    repository.findById.mockResolvedValue(null);
    repository.delete.mockResolvedValue(false);
    repository.restore.mockResolvedValue(null);
    repository.forceDelete.mockResolvedValue(false);

    for (const attempt of [
      () => service.findOne('missing', noInclude),
      () => service.remove('missing'),
      () => service.restore('missing'),
      () => service.forceDelete('missing'),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundException);
    }
  });

  it('refuses an include the caller may not read', async () => {
    stored();
    signedInAs('boss', 'admin');

    // Admins can't read courses.
    await expect(service.findOne('a', { include: ['course'] })).rejects.toMatchObject({
      status: 422,
    });
  });
});
