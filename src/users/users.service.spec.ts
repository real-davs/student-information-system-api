import { PasswordResetService, SessionService } from '@nestjs/authentication';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from './users.schema.js';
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
  });

  it('ends every session of a deactivated user', async () => {
    const user = { id: 'u1' };
    repository.deactivate.mockResolvedValue({ user, changed: true });

    await expect(service.deactivate('u1', admin)).resolves.toBe(user);
    expect(sessions.revokeAll).toHaveBeenCalledWith('u1');
  });

  it('activates a user', async () => {
    const user = { id: 'u1' };
    repository.activate.mockResolvedValue({ user, changed: true });

    await expect(service.activate('u1')).resolves.toBe(user);
  });

  it('rebuilds the name when an update sends the parts', async () => {
    repository.update.mockResolvedValue({ id: 'u1' });

    await service.update('u1', { firstName: 'Jose', lastName: 'Rizal' });

    expect(repository.update).toHaveBeenCalledWith({
      id: 'u1',
      email: undefined,
      name: 'Jose Rizal',
    });
  });

  it('leaves the name alone on an email-only update', async () => {
    repository.update.mockResolvedValue({ id: 'u1' });

    await service.update('u1', { email: 'new@example.com' });

    expect(repository.update).toHaveBeenCalledWith({
      id: 'u1',
      email: 'new@example.com',
      name: undefined,
    });
  });

  it('throws NotFoundException for a missing user', async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
    await expect(service.update('missing', { firstName: 'x', lastName: 'y' })).rejects.toThrow(NotFoundException);
  });

  it('throws NotFoundException when deactivating or activating a missing user', async () => {
    repository.deactivate.mockResolvedValue(null);
    repository.activate.mockResolvedValue(null);

    await expect(service.deactivate('missing', admin)).rejects.toThrow(NotFoundException);
    await expect(service.activate('missing')).rejects.toThrow(NotFoundException);
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });
});
