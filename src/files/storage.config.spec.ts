import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk } from '@nestjs/storage';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStorageOptions, filesBaseUrl } from './storage.config.js';

describe('createStorageOptions', () => {
  const signingKey = 'x'.repeat(40);
  let root: string;

  const configFrom = (given: Record<string, string | undefined>) => {
    const values: Record<string, string | undefined> = {
      'storage.driver': 'local',
      'api.prefix': 'api',
      'api.version': '1',
      ...given,
    };
    return {
      get: (key: string) => values[key],
      getOrThrow: (key: string) => {
        const value = values[key];
        if (!value) throw new Error(`Missing config ${key}`);
        return value;
      },
    } as unknown as ConfigService;
  };

  beforeAll(async () => {
    // LocalDisk creates its folder, so keep it out of the project
    root = await mkdtemp(join(tmpdir(), 'storage-config-'));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('defaults to the private disk', () => {
    const options = createStorageOptions(
      configFrom({
        'app.url': 'http://localhost:3000',
        'storage.root': root,
        'storage.signingKey': signingKey,
      }),
    );

    expect(options.default).toBe('private');
    expect(options.disks?.['private']).toBeInstanceOf(LocalDisk);
  });

  it('reads the app url from the app config', () => {
    expect(() =>
      createStorageOptions(
        configFrom({
          'storage.root': root,
          'storage.signingKey': signingKey,
        }),
      ),
    ).toThrow('Missing config app.url');
  });

  it('refuses to start without a signing key', () => {
    expect(() =>
      createStorageOptions(
        configFrom({
          'app.url': 'http://localhost:3000',
          'storage.root': root,
        }),
      ),
    ).toThrow('Missing config storage.signingKey');
  });

  it('refuses a signing key shorter than 32 characters', () => {
    expect(() =>
      createStorageOptions(
        configFrom({
          'app.url': 'http://localhost:3000',
          'storage.root': root,
          'storage.signingKey': 'short',
        }),
      ),
    ).toThrow(/32 characters/);
  });

  it('signs links for the files route, under the prefix and version', () => {
    expect(filesBaseUrl(configFrom({ 'app.url': 'https://sis.example.com/', 'api.prefix': '/api/' }))).toBe(
      'https://sis.example.com/api/v1/files',
    );
    expect(filesBaseUrl(configFrom({ 'app.url': 'http://localhost:3000', 'api.prefix': '' }))).toBe(
      'http://localhost:3000/v1/files',
    );
  });

  it('uses a bucket, without a signing key, when the driver is s3', () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'id');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'secret');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });

    const options = createStorageOptions(
      configFrom({
        'storage.driver': 's3',
        'storage.s3.privateBucket': 'sis-private',
        'storage.s3.region': 'auto',
        'storage.s3.endpoint': 'https://account.r2.cloudflarestorage.com',
      }),
    );

    expect(options.disks?.['private']).toBeInstanceOf(S3Disk);
    expect(options.disks?.['private']).toMatchObject({ bucket: 'sis-private', region: 'auto' });
  });
});
