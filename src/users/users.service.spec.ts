import { EmailVerificationService, PasswordResetService, SessionService } from '@nestjs/authentication';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from './entities/user.entity.js';
import { AccountStatusMailer } from './account-status/account-status.mailer.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  const repository = {
    create: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    deactivate: vi.fn(),
    activate: vi.fn(),
  };
  const sessions = { revokeAll: vi.fn() };
  const passwordReset = { request: vi.fn() };
  const emailVerification = { send: vi.fn() };
  const accountStatusMailer = { deactivated: vi.fn(), reactivated: vi.fn() };
  const admin = { id: 'admin' } as User;

  let service: UsersService;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: UsersRepository, useValue: repository },
        { provide: SessionService, useValue: sessions },
        { provide: PasswordResetService, useValue: passwordReset },
        { provide: EmailVerificationService, useValue: emailVerification },
        { provide: AccountStatusMailer, useValue: accountStatusMailer },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  it('creates the account with its roles, no password, and sends the welcome link', async () => {
    repository.create.mockResolvedValue({ email: 'jose@example.com' });

    await service.create({
      firstName: 'Jose',
      middleName: 'Protacio',
      lastName: 'Rizal',
      suffix: 'Jr.',
      email: 'Jose@Example.com',
      roles: ['registrar'],
    });

    expect(repository.create).toHaveBeenCalledWith({
      name: 'Jose Protacio Rizal Jr.',
      email: 'Jose@Example.com',
      passwordHash: null,
      roles: ['registrar'],
    });
    // The stored, normalized address.
    expect(passwordReset.request).toHaveBeenCalledWith('jose@example.com');
  });

  it("refuses to deactivate the caller's own account", async () => {
    await expect(service.deactivate('admin', admin)).rejects.toMatchObject({
      rule: 'cannot-deactivate-self',
    });
    expect(repository.deactivate).not.toHaveBeenCalled();
    expect(accountStatusMailer.deactivated).not.toHaveBeenCalled();
  });

  it('ends every session of a deactivated user', async () => {
    const user = { id: 'u1' };
    repository.deactivate.mockResolvedValue({ user, changed: true });

    await expect(service.deactivate('u1', admin)).resolves.toBe(user);
    expect(sessions.revokeAll).toHaveBeenCalledWith('u1');
    expect(accountStatusMailer.deactivated).toHaveBeenCalledExactlyOnceWith(user);
  });

  it('activates a user and emails them', async () => {
    const user = { id: 'u1' };
    repository.activate.mockResolvedValue({ user, changed: true });

    await expect(service.activate('u1')).resolves.toBe(user);
    expect(accountStatusMailer.reactivated).toHaveBeenCalledExactlyOnceWith(user);
  });

  it("emails nobody when the account's status didn't change", async () => {
    const user = { id: 'u1' };
    repository.deactivate.mockResolvedValue({ user, changed: false });
    repository.activate.mockResolvedValue({ user, changed: false });

    await service.deactivate('u1', admin);
    await service.activate('u1');

    expect(accountStatusMailer.deactivated).not.toHaveBeenCalled();
    expect(accountStatusMailer.reactivated).not.toHaveBeenCalled();
  });

  it('emails nobody when the change rolls back', async () => {
    repository.deactivate.mockRejectedValue(new Error('rolled back'));
    repository.activate.mockRejectedValue(new Error('rolled back'));

    await expect(service.deactivate('u1', admin)).rejects.toThrow('rolled back');
    await expect(service.activate('u1')).rejects.toThrow('rolled back');

    expect(accountStatusMailer.deactivated).not.toHaveBeenCalled();
    expect(accountStatusMailer.reactivated).not.toHaveBeenCalled();
  });

  it('rebuilds the name when an update sends the parts', async () => {
    repository.findById.mockResolvedValue({ id: 'u1' });
    repository.update.mockResolvedValue({ id: 'u1' });

    await service.update('u1', { firstName: 'Jose', lastName: 'Rizal' });

    expect(repository.update).toHaveBeenCalledWith({
      id: 'u1',
      email: undefined,
      name: 'Jose Rizal',
    });
  });

  it('leaves the name alone on an email-only update', async () => {
    repository.findById.mockResolvedValue({ id: 'u1', email: 'old@example.com' });
    repository.update.mockResolvedValue({ id: 'u1', email: 'new@example.com' });
    emailVerification.send.mockResolvedValue(undefined);

    await service.update('u1', { email: 'new@example.com' });

    expect(repository.update).toHaveBeenCalledWith({
      id: 'u1',
      email: 'new@example.com',
      name: undefined,
    });
  });

  it('sends a verification link and ends the sessions when the email changed', async () => {
    const changed = { id: 'u1', email: 'new@example.com' };
    repository.findById.mockResolvedValue({ id: 'u1', email: 'old@example.com' });
    repository.update.mockResolvedValue(changed);
    emailVerification.send.mockResolvedValue(undefined);

    await service.update('u1', { email: 'new@example.com' });

    expect(sessions.revokeAll).toHaveBeenCalledWith('u1');
    expect(emailVerification.send).toHaveBeenCalledWith(changed);
  });

  it('sends nothing and keeps the sessions when the email is unchanged', async () => {
    repository.findById.mockResolvedValue({ id: 'u1', email: 'same@example.com' });
    repository.update.mockResolvedValue({ id: 'u1', email: 'same@example.com' });

    await service.update('u1', { email: 'same@example.com', firstName: 'A', lastName: 'B' });

    expect(sessions.revokeAll).not.toHaveBeenCalled();
    expect(emailVerification.send).not.toHaveBeenCalled();
  });

  it('does not fail the update when the verification email cannot be sent', async () => {
    repository.findById.mockResolvedValue({ id: 'u1', email: 'old@example.com' });
    repository.update.mockResolvedValue({ id: 'u1', email: 'new@example.com' });
    emailVerification.send.mockRejectedValue(new Error('smtp down'));

    await expect(service.update('u1', { email: 'new@example.com' })).resolves.toBeDefined();
  });

  it('throws NotFoundException for a missing user', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
    await expect(service.update('missing', { firstName: 'x', lastName: 'y' })).rejects.toThrow(NotFoundException);
  });

  it('throws NotFoundException when deactivating or activating a missing user', async () => {
    repository.deactivate.mockResolvedValue(null);
    repository.activate.mockResolvedValue(null);

    await expect(service.deactivate('missing', admin)).rejects.toThrow(NotFoundException);
    await expect(service.activate('missing')).rejects.toThrow(NotFoundException);
    expect(sessions.revokeAll).not.toHaveBeenCalled();
    expect(accountStatusMailer.deactivated).not.toHaveBeenCalled();
    expect(accountStatusMailer.reactivated).not.toHaveBeenCalled();
  });
});
