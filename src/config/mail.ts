import { registerAs } from '@nestjs/config';
import {
  FileMailTransport,
  type MailTransport,
  ResendTransport,
  SmtpTransport,
} from '@nestjs/mail';
import z from 'zod';
import { defined } from '../lib/utils.js';

const required = (name: string): string => {
  const value = process.env[name];
  if (!value)
    throw new Error(`${name} is required when MAIL_TRANSPORT is ${process.env['MAIL_TRANSPORT']}.`);

  return value;
};

/**
 * `file` (the default) writes every mail to an `.eml` file in MAIL_DIRECTORY, for development.
 * `smtp` sends through SMTP_URL, `resend` through RESEND_API_KEY. Production refuses `file`.
 */
const mailConfig = registerAs('mail', () => {
  const transport = z
    .enum(['file', 'smtp', 'resend'])
    .parse(process.env['MAIL_TRANSPORT'] || 'file');

  if (transport === 'file' && process.env['NODE_ENV'] === 'production') {
    throw new Error('MAIL_TRANSPORT must be smtp or resend in production: file delivers no mail.');
  }

  return {
    transport,
    from:
      process.env['MAIL_FROM'] ||
      'Student Information System <student.information.system@example.com>',
    directory: process.env['MAIL_DIRECTORY'] || 'var/mail',
    smtpUrl: transport === 'smtp' ? required('SMTP_URL') : undefined,
    resendApiKey: transport === 'resend' ? required('RESEND_API_KEY') : undefined,
  };
});

export default mailConfig;

export type MailConfig = ReturnType<typeof mailConfig>;

/** The transport the `mail` config names. The config has already checked its settings. */
export function createMailTransport(config: MailConfig): MailTransport {
  if (config.transport === 'smtp') {
    return new SmtpTransport({ url: defined(config.smtpUrl), pool: true });
  }
  if (config.transport === 'resend') {
    return new ResendTransport({ apiKey: defined(config.resendApiKey) });
  }

  return new FileMailTransport({ directory: config.directory });
}
