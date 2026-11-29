import type { AuthenticationRegistry, PasswordResetLink } from '@nestjs/authentication';
import type { ConfigService } from '@nestjs/config';
import type { Mailer } from '@nestjs/mail';
import type { UsersRepository } from '../../users/users.repository.js';
import { PasswordResetMailer, PasswordResetMail, WelcomeMail } from './password-reset.mailer.js';

describe('PasswordResetMailer', () => {
  const users = {
    findCredentials: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const mailer = { send: vi.fn() };
  const registry = { registerHandler: vi.fn() };
  const config = { getOrThrow: vi.fn(() => 1440) };
  const link = {
    userId: 'u1',
    email: 'ada@example.com',
    url: 'http://localhost:3000/reset-password?token=t',
  } as PasswordResetLink;

  let handler: PasswordResetMailer;

  beforeEach(() => {
    vi.clearAllMocks();
    handler = new PasswordResetMailer(
      users as unknown as UsersRepository,
      mailer as unknown as Mailer,
      config as unknown as ConfigService,
      registry as unknown as AuthenticationRegistry,
    );
  });

  it('registers itself as the password reset handler', () => {
    expect(registry.registerHandler).toHaveBeenCalledWith('passwordReset', handler);
  });

  it('finds the account and its password hash for an address', async () => {
    users.findCredentials.mockResolvedValue({
      user: { id: 'u1', email: 'ada@example.com', deactivatedAt: null },
      password: 'hash',
    });

    await expect(handler.findUser('ada@example.com')).resolves.toEqual({
      id: 'u1',
      email: 'ada@example.com',
      passwordHash: 'hash',
    });
  });

  it('finds nothing for an unknown address', async () => {
    users.findCredentials.mockResolvedValue(null);

    await expect(handler.findUser('nobody@example.com')).resolves.toBeNull();
  });

  it("passes on a staff-created account's missing password", async () => {
    users.findCredentials.mockResolvedValue({
      user: { id: 'u1', email: 'ada@example.com', deactivatedAt: null },
      password: null,
    });

    await expect(handler.findUser('ada@example.com')).resolves.toMatchObject({
      passwordHash: null,
    });
  });

  it('gives a deactivated account no link', async () => {
    users.findCredentials.mockResolvedValue({
      user: {
        id: 'u1',
        email: 'ada@example.com',
        deactivatedAt: '2026-11-29T08:00:00.000Z',
      },
      password: 'hash',
    });

    await expect(handler.findUser('ada@example.com')).resolves.toBeNull();
  });

  it('sends the reset link, and how long it works, to the address it was given', async () => {
    users.findCredentials.mockResolvedValue({ user: {}, password: 'hash' });

    await handler.send(link);

    expect(mailer.send).toHaveBeenCalledWith(PasswordResetMail, {
      to: 'ada@example.com',
      data: { ...link, validFor: '24 hours' },
    });
  });

  it('welcomes an account that has no password yet', async () => {
    users.findCredentials.mockResolvedValue({ user: {}, password: null });

    await handler.send(link);

    expect(mailer.send).toHaveBeenCalledWith(WelcomeMail, {
      to: 'ada@example.com',
      data: { ...link, validFor: '24 hours' },
    });
  });

  it('stores the new hash for the account', async () => {
    await handler.updatePassword('u1', 'new-hash');

    expect(users.updatePasswordHash).toHaveBeenCalledWith('u1', 'new-hash');
  });

  it('renders the reset and welcome mails with the link and its lifetime', () => {
    const data = { ...link, validFor: '24 hours' };
    const context = { url: link.url, validFor: '24 hours' };

    expect(new PasswordResetMail().render(data)).toEqual({
      subject: 'Reset your password',
      template: 'reset-password',
      context,
    });
    expect(new WelcomeMail().render(data)).toEqual({
      subject: 'Your Student Information System account is ready',
      template: 'welcome',
      context,
    });
  });
});
