import { registerAs } from '@nestjs/config';
import z from 'zod';

export default registerAs('storage', () => ({
  driver: z.enum(['local', 's3']).parse(process.env['STORAGE_DRIVER'] || 'local'),
  root: process.env['STORAGE_ROOT'] ?? 'storage',
  signingKey: process.env['STORAGE_SIGNING_KEY'],
  /** How long a download link works. */
  downloadUrlMinutes: z.coerce
    .number()
    .int()
    .positive()
    .parse(process.env['FILE_DOWNLOAD_URL_MINUTES'] || 5),

  // Credentials come from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
  s3: {
    endpoint: process.env['S3_ENDPOINT'] || undefined,
    region: process.env['S3_REGION'] || 'auto',
    privateBucket: process.env['S3_PRIVATE_BUCKET'] || 'store-private',
    /** `https://endpoint/bucket/key`, which MinIO and most self-hosted stores need. */
    forcePathStyle: process.env['S3_FORCE_PATH_STYLE'] === 'true',
  },
}));
