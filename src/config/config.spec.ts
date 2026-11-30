import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import apiConfig from './api.js';
import appConfig from './app.js';
import authConfig, { describeMinutes } from './auth.js';
import databaseConfig from './database.js';
import storageConfig from './storage.js';

const KEYS = [
  'API_PREFIX',
  'API_VERSION',
  'APP_URL',
  'STORAGE_DRIVER',
  'STORAGE_ROOT',
  'STORAGE_SIGNING_KEY',
  'FILE_DOWNLOAD_URL_MINUTES',
  'S3_REGION',
  'S3_FORCE_PATH_STYLE',
  'DATABASE_URL',
  'DATABASE_PATH',
  'AUTH_PASSWORD_LINK_MINUTES',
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
    expect(apiConfig()).toEqual({ prefix: 'api', version: '1' });
    expect(appConfig()).toMatchObject({ url: 'http://localhost:3000' });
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

    expect(apiConfig()).toEqual({ prefix: 'v-api', version: '2' });
  });

  it('reads the app url and storage settings from the environment', () => {
    vi.stubEnv('APP_URL', 'https://sis.example.com');
    vi.stubEnv('STORAGE_DRIVER', 's3');
    vi.stubEnv('STORAGE_ROOT', '/data/files');
    vi.stubEnv('STORAGE_SIGNING_KEY', 'k'.repeat(32));

    expect(appConfig()).toMatchObject({ url: 'https://sis.example.com' });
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

  it('keeps the SQLite file in src/database by default', () => {
    expect(databaseConfig()).toMatchObject({ path: 'src/database/sis.db' });
  });

  it('reads the database path from the environment', () => {
    vi.stubEnv('DATABASE_PATH', '/data/sis.db');

    expect(databaseConfig()).toMatchObject({ path: '/data/sis.db' });
  });
});
