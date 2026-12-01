import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import type { User } from '../entities/user.entity.js';
import { AccountDeactivatedMail, AccountReactivatedMail, AccountStatusMailer } from './account-status.mailer.js';

describe('AccountStatusMailer', () => {
  const mailer = { send: vi.fn() };
  const user = { id: 'u1', email: 'ada@example.com' } as User;
  let accountStatusMailer: AccountStatusMailer;

  beforeEach(async () => {
    vi.resetAllMocks();
    mailer.send.mockResolvedValue({});
    const moduleRef = await Test.createTestingModule({
      providers: [
        AccountStatusMailer,
        { provide: Mailer, useValue: mailer },
        { provide: ConfigService, useValue: { getOrThrow: () => 'https://auth.example.com' } },
      ],
    }).compile();

    accountStatusMailer = moduleRef.get(AccountStatusMailer);
  });

  it('sends the deactivated email, with no link', () => {
    accountStatusMailer.deactivated(user);

    expect(mailer.send).toHaveBeenCalledWith(AccountDeactivatedMail, { to: 'ada@example.com' });
  });

  it("sends the reactivated email with the auth app's sign-in link", () => {
    accountStatusMailer.reactivated(user);

    expect(mailer.send).toHaveBeenCalledWith(AccountReactivatedMail, {
      to: 'ada@example.com',
      data: { url: 'https://auth.example.com/sign-in' },
    });
  });

  it('logs a failed delivery instead of throwing', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    mailer.send.mockRejectedValue(new Error('SMTP down'));

    expect(() => accountStatusMailer.deactivated(user)).not.toThrow();
    await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
    expect(logged.mock.calls[0]?.[0]).toContain('u1');
  });
});
