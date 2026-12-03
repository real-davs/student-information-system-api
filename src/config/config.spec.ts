import { FileMailTransport, ResendTransport, SmtpTransport } from '@nestjs/mail';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import apiConfig from './api.js';
import appConfig from './app.js';
import authConfig, { describeMinutes } from './auth.js';
import databaseConfig from './database.js';
import enrollmentConfig from './enrollment.js';
import gradesConfig from './grades.js';
import mailConfig, { createMailTransport } from './mail.js';
import storageConfig from './storage.js';

const KEYS = [
  'API_PREFIX',
  'API_VERSION',
  'APP_URL',
  'APP_TIMEZONE',
  'STORAGE_DRIVER',
  'STORAGE_ROOT',
  'STORAGE_SIGNING_KEY',
  'FILE_DOWNLOAD_URL_MINUTES',
  'S3_REGION',
  'S3_FORCE_PATH_STYLE',
  'DATABASE_URL',
  'AUTH_PASSWORD_LINK_MINUTES',
  'AUTH_URL',
  'ADMISSION_PORTAL_URL',
  'PRIVACY_NOTICE_VERSION',
  'REQUIREMENT_REMINDER_CRON',
  'TRUST_PROXY',
  'MAIL_TRANSPORT',
  'MAIL_FROM',
  'MAIL_DIRECTORY',
  'SMTP_URL',
  'RESEND_API_KEY',
  'NODE_ENV',
];

describe('config', () => {
  beforeEach(() => {
    // Start from an environment without any of these variables set
    for (const key of KEYS) vi.stubEnv(key, undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the defaults when the environment is empty', () => {
    expect(apiConfig()).toEqual({ prefix: 'api', version: '1', trustProxy: false });
    expect(appConfig()).toMatchObject({
      url: 'http://localhost:3000',
      timezone: 'UTC',
      authUrl: 'http://localhost:3001',
      admissionPortalUrl: 'http://localhost:3002',
      privacyNoticeVersion: '2026-1',
    });
    expect(mailConfig()).toMatchObject({ transport: 'file', directory: 'var/mail' });
    expect(storageConfig()).toMatchObject({
      driver: 'local',
      root: 'storage',
      downloadUrlMinutes: 5,
      s3: { region: 'auto', forcePathStyle: false },
    });
    expect(authConfig()).toEqual({ passwordLinkMinutes: 1440 });
  });

  it("reads the password link lifetime, and refuses one that isn't whole minutes", () => {
    vi.stubEnv('AUTH_PASSWORD_LINK_MINUTES', '90');
    expect(authConfig()).toEqual({ passwordLinkMinutes: 90 });

    vi.stubEnv('AUTH_PASSWORD_LINK_MINUTES', 'soon');
    expect(() => authConfig()).toThrow(ZodError);
  });

  it('describes a link lifetime for an email', () => {
    expect(describeMinutes(1440)).toBe('24 hours');
    expect(describeMinutes(60)).toBe('1 hour');
    expect(describeMinutes(90)).toBe('90 minutes');
  });

  it('reads the api prefix and version from the environment', () => {
    vi.stubEnv('API_PREFIX', 'v-api');
    vi.stubEnv('API_VERSION', '2');

    expect(apiConfig()).toEqual({ prefix: 'v-api', version: '2', trustProxy: false });
  });

  it('reads the time zone, and refuses anything but a time zone name', () => {
    vi.stubEnv('APP_TIMEZONE', 'Asia/Manila');
    expect(appConfig()).toMatchObject({ timezone: 'Asia/Manila' });

    for (const invalid of ['Asia/Manilla', '+08:00', '-05:00', 'soon']) {
      vi.stubEnv('APP_TIMEZONE', invalid);
      expect(() => appConfig()).toThrow('APP_TIMEZONE');
    }
  });

  it('trusts only the proxies TRUST_PROXY names', () => {
    vi.stubEnv('TRUST_PROXY', ' 10.0.0.5, 10.1.0.0/16 ,loopback');
    expect(apiConfig()).toMatchObject({ trustProxy: '10.0.0.5, 10.1.0.0/16, loopback' });

    // Trusting every caller would let anyone fake their IP address.
    for (const everyone of ['true', '*', '1']) {
      vi.stubEnv('TRUST_PROXY', everyone);
      expect(() => apiConfig()).toThrow('TRUST_PROXY');
    }
  });

  it('requires the auth app and admission portal urls in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => appConfig()).toThrow('AUTH_URL');

    vi.stubEnv('AUTH_URL', 'https://auth.example.com');
    expect(() => appConfig()).toThrow('ADMISSION_PORTAL_URL');

    vi.stubEnv('ADMISSION_PORTAL_URL', 'https://admission.example.com');
    expect(appConfig()).toMatchObject({
      authUrl: 'https://auth.example.com',
      admissionPortalUrl: 'https://admission.example.com',
    });
  });

  it('chooses the mail transport from MAIL_TRANSPORT', () => {
    expect(createMailTransport(mailConfig())).toBeInstanceOf(FileMailTransport);

    vi.stubEnv('MAIL_TRANSPORT', 'smtp');
    vi.stubEnv('SMTP_URL', 'smtp://user:pass@smtp.example.com:587');
    expect(createMailTransport(mailConfig())).toBeInstanceOf(SmtpTransport);

    vi.stubEnv('MAIL_TRANSPORT', 'resend');
    vi.stubEnv('RESEND_API_KEY', 're_test');
    expect(createMailTransport(mailConfig())).toBeInstanceOf(ResendTransport);
  });

  it("refuses a mail transport that's missing its settings, or unknown", () => {
    vi.stubEnv('MAIL_TRANSPORT', 'smtp');
    expect(() => mailConfig()).toThrow('SMTP_URL');

    vi.stubEnv('MAIL_TRANSPORT', 'resend');
    expect(() => mailConfig()).toThrow('RESEND_API_KEY');

    vi.stubEnv('MAIL_TRANSPORT', 'pigeon');
    expect(() => mailConfig()).toThrow(ZodError);
  });

  it('refuses the file transport in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => mailConfig()).toThrow('MAIL_TRANSPORT');

    vi.stubEnv('MAIL_TRANSPORT', 'resend');
    vi.stubEnv('RESEND_API_KEY', 're_test');
    expect(mailConfig()).toMatchObject({ transport: 'resend' });
  });

  it('reads the app url and storage settings from the environment', () => {
    vi.stubEnv('APP_URL', 'https://sis.example.com');
    vi.stubEnv('STORAGE_DRIVER', 's3');
    vi.stubEnv('STORAGE_ROOT', '/data/files');
    vi.stubEnv('STORAGE_SIGNING_KEY', 'k'.repeat(32));
    vi.stubEnv('PRIVACY_NOTICE_VERSION', '2027-1');

    expect(appConfig()).toMatchObject({
      url: 'https://sis.example.com',
      privacyNoticeVersion: '2027-1',
    });
    expect(storageConfig()).toMatchObject({
      driver: 's3',
      root: '/data/files',
      signingKey: 'k'.repeat(32),
    });
  });

  it('reads the download link lifetime, and refuses an unknown driver', () => {
    vi.stubEnv('FILE_DOWNLOAD_URL_MINUTES', '10');
    expect(storageConfig()).toMatchObject({ downloadUrlMinutes: 10 });

    vi.stubEnv('FILE_DOWNLOAD_URL_MINUTES', '0');
    expect(() => storageConfig()).toThrow(ZodError);

    vi.stubEnv('FILE_DOWNLOAD_URL_MINUTES', undefined);
    vi.stubEnv('STORAGE_DRIVER', 'ftp');
    expect(() => storageConfig()).toThrow(ZodError);
  });

  it('reads the database url from the environment', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://db/test');

    expect(databaseConfig()).toMatchObject({ url: 'postgresql://db/test' });
  });

  it('uses the local database from compose.yaml by default', () => {
    expect(databaseConfig()).toEqual({ url: 'postgresql://sis:sis@localhost:5432/sis' });
  });

  it('requires a database url in production', () => {
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => databaseConfig()).toThrow('DATABASE_URL is required in production.');
  });

  it('lists grades with two decimals, every passing one allowed', () => {
    const { allowed, passing } = gradesConfig();

    for (const grade of allowed) expect(grade).toMatch(/^\d{1,3}\.\d{2}$/);
    expect(new Set(allowed).size).toBe(allowed.length);
    expect(allowed).toEqual(expect.arrayContaining(passing));
  });

  it('reads the requirement reminder schedule, and refuses an invalid one', () => {
    expect(enrollmentConfig()).toEqual({ requirementReminderCron: '0 8 * * 1' });

    vi.stubEnv('REQUIREMENT_REMINDER_CRON', '30 7 * * 5');
    expect(enrollmentConfig()).toEqual({ requirementReminderCron: '30 7 * * 5' });

    vi.stubEnv('REQUIREMENT_REMINDER_CRON', 'every monday');
    expect(() => enrollmentConfig()).toThrow('REQUIREMENT_REMINDER_CRON');
  });
});
