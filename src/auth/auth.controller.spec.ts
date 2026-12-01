import { EmailVerificationService, SessionService } from '@nestjs/authentication';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../users/entities/user.entity.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials/credentials.service.js';

describe('AuthController', () => {
  const credentials = { register: vi.fn(), verify: vi.fn() };
  const sessions = { create: vi.fn(), revoke: vi.fn() };
  const verification = { send: vi.fn() };

  const user: User = {
    id: 'u1',
    name: 'Ada',
    email: 'ada@example.com',
    emailVerifiedAt: null,
    deactivatedAt: null,
    roles: ['applicant'],
  };

  let controller: AuthController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: CredentialsService, useValue: credentials },
        { provide: SessionService, useValue: sessions },
        { provide: EmailVerificationService, useValue: verification },
      ],
    }).compile();

    controller = moduleRef.get(AuthController);
  });

  it('registers the account and sends the verification email', async () => {
    credentials.register.mockResolvedValue(user);

    await expect(
      controller.signUp({
        firstName: 'Ada',
        middleName: null,
        lastName: 'Lovelace',
        suffix: null,
        email: 'ada@example.com',
        password: 'correct horse battery',
      }),
    ).resolves.toBe(user);

    expect(credentials.register).toHaveBeenCalledWith('Ada Lovelace', 'ada@example.com', 'correct horse battery');
    expect(verification.send).toHaveBeenCalledWith(user);
  });

  it('rejects sign-in with a wrong email or password', async () => {
    credentials.verify.mockResolvedValue(null);

    await expect(
      controller.signIn({
        email: 'ada@example.com',
        password: 'wrong',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('refuses a deactivated account, once its password matched', async () => {
    credentials.verify.mockResolvedValue({
      ...user,
      deactivatedAt: '2026-11-29T08:00:00.000Z',
    });

    await expect(controller.signIn({ email: 'ada@example.com', password: 'right' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('opens a session and returns its token, expiry and user', async () => {
    const expiresAt = new Date('2026-11-27T16:00:00.000Z');
    credentials.verify.mockResolvedValue(user);
    sessions.create.mockResolvedValue({ token: 't0k', session: { expiresAt } });

    await expect(
      controller.signIn({
        email: 'ada@example.com',
        password: 'correct horse battery',
      }),
    ).resolves.toEqual({
      token: 't0k',
      expiresAt: '2026-11-27T16:00:00.000Z',
      user,
    });
    expect(sessions.create).toHaveBeenCalledWith('u1');
  });

  it('revokes the current session on logout', async () => {
    const session = { id: 's1', userId: 'u1' } as never;

    await controller.logout(session);

    expect(sessions.revoke).toHaveBeenCalledWith('s1', { userId: 'u1' });
  });
});
