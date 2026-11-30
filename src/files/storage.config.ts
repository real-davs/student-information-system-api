import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/** Where `FilesController` serves the local disk's signed URLs, under the prefix and version. */
export const filesBaseUrl = (config: ConfigService): string => {
  const appUrl = config.getOrThrow<string>('app.url').replace(/\/+$/, '');
  const prefix = (config.get<string>('api.prefix') ?? '').replace(/^\/+|\/+$/g, '');
  const version = config.getOrThrow<string>('api.version');

  return [appUrl, prefix, `v${version}`, 'files'].filter(Boolean).join('/');
};

/**
 * One `private` disk: a bucket when `STORAGE_DRIVER=s3`, which presigns its own
 * links, else a folder whose links this API signs and serves.
 */
export function createStorageOptions(config: ConfigService): StorageModuleOptions {
  if (config.getOrThrow<string>('storage.driver') === 's3') {
    const endpoint = config.get<string>('storage.s3.endpoint');

    return {
      default: 'private',
      disks: {
        private: new S3Disk({
          bucket: config.getOrThrow<string>('storage.s3.privateBucket'),
          region: config.getOrThrow<string>('storage.s3.region'),
          ...(endpoint ? { endpoint } : {}),
          forcePathStyle: config.get<boolean>('storage.s3.forcePathStyle') ?? false,
        }),
      },
    };
  }

  const root = config.getOrThrow<string>('storage.root');
  return {
    default: 'private',
    disks: {
      private: new LocalDisk({
        root: `${root}/private`,
        signedUrls: {
          baseUrl: filesBaseUrl(config),
          keys: [config.getOrThrow<string>('storage.signingKey')],
        },
      }),
    },
  };
}
