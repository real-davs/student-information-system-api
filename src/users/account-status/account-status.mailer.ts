import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer, type Mailable } from '@nestjs/mail';
import type { User } from '../entities/user.entity.js';

@Injectable()
export class AccountDeactivatedMail implements Mailable {
  render() {
    return { subject: 'Your account has been deactivated', template: 'account-deactivated' };
  }
}

@Injectable()
export class AccountReactivatedMail implements Mailable<{ url: string }> {
  render({ url }: { url: string }) {
    return {
      subject: 'Your account has been reactivated',
      template: 'account-reactivated',
      context: { url },
    };
  }
}

/**
 * Tells a user their account was deactivated or reactivated. Called after the change
 * commits, so a rolled-back change sends nothing. The mail goes out in the background:
 * a delivery failure is logged and never fails the request that made the change.
 */
@Injectable()
export class AccountStatusMailer {
  private readonly logger = new Logger(AccountStatusMailer.name);
  private readonly signInUrl: string;

  constructor(
    private readonly mailer: Mailer,
    config: ConfigService,
  ) {
    this.signInUrl = new URL('/sign-in', config.getOrThrow<string>('app.authUrl')).href;
  }

  deactivated(user: User): void {
    this.inBackground(user, this.mailer.send(AccountDeactivatedMail, { to: user.email }));
  }

  reactivated(user: User): void {
    this.inBackground(
      user,
      this.mailer.send(AccountReactivatedMail, { to: user.email, data: { url: this.signInUrl } }),
    );
  }

  private inBackground(user: User, sending: Promise<unknown>): void {
    sending.catch((error: unknown) => {
      this.logger.error(`Couldn't email user ${user.id} about their account status.`, error);
    });
  }
}
