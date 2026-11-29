import { ConfigService } from '@nestjs/config';
import { LocalDisk } from '@nestjs/storage';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStorageOptions } from './storage.config.js';

describe('createStorageOptions', () => {
  const signingKey = 'x'.repeat(40);
  let root: string;

  const configFrom = (values: Record<string, string | undefined>) =>
    ({
      getOrThrow: (key: string) => {
        const value = values[key];
        if (!value) throw new Error(`Missing config ${key}`);
        return value;
      },
    }) as unknown as ConfigService;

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
});
