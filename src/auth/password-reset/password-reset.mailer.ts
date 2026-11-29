import {
  AuthenticationRegistry,
  PasswordResetHandler,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer, type Mailable } from '@nestjs/mail';
import { describeMinutes } from '../../config/auth.js';
import { UsersRepository } from '../../users/users.repository.js';

/** A password link, with how long it works in words ("24 hours"). */
export type PasswordLinkMailData = PasswordResetLink & { validFor: string };

@Injectable()
export class PasswordResetMail implements Mailable<PasswordLinkMailData> {
  render({ url, validFor }: PasswordLinkMailData) {
    return {
      subject: 'Reset your password',
      template: 'reset-password',
      context: { url, validFor },
    };
  }
}

/** For an account staff created: it has no password until this link sets one. */
@Injectable()
export class WelcomeMail implements Mailable<PasswordLinkMailData> {
  render({ url, validFor }: PasswordLinkMailData) {
    return {
      subject: 'Your Student Information System account is ready',
      template: 'welcome',
      context: { url, validFor },
    };
  }
}

@Injectable()
export class PasswordResetMailer extends PasswordResetHandler {
  private readonly validFor: string;

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly mailer: Mailer,
    config: ConfigService,
    registry: AuthenticationRegistry,
  ) {
    super();
    this.validFor = describeMinutes(config.getOrThrow<number>('auth.passwordLinkMinutes'));
    registry.registerHandler('passwordReset', this);
  }

  // The link goes to the address the account has stored, and works only while
  // the account keeps that address and this hash: any change invalidates it.
  // A deactivated account gets no link.
  async findUser(email: string) {
    const found = await this.usersRepository.findCredentials(email);
    if (!found || found.user.deactivatedAt) return null;

    return {
      id: found.user.id,
      email: found.user.email,
      passwordHash: found.password,
    };
  }

  // An account with no password yet was created by staff: its first link is a welcome.
  async send(link: PasswordResetLink) {
    const found = await this.usersRepository.findCredentials(link.email);
    const mail = found && found.password === null ? WelcomeMail : PasswordResetMail;

    await this.mailer.send(mail, {
      to: link.email,
      data: { ...link, validFor: this.validFor },
    });
  }

  updatePassword(userId: string, passwordHash: string) {
    return this.usersRepository.updatePasswordHash(userId, passwordHash);
  }
}
