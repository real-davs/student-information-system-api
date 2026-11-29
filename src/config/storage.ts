import { registerAs } from '@nestjs/config';

export default registerAs('storage', () => ({
  driver: process.env['STORAGE_DRIVER'] ?? 'local',
  root: process.env['STORAGE_ROOT'] ?? 'storage',
  signingKey: process.env['STORAGE_SIGNING_KEY'],

  s3: {
    endpoint: process.env['S3_ENDPOINT'],
    region: process.env['S3_REGION'] ?? 'auto',
    privateBucket: process.env['S3_PRIVATE_BUCKET'] ?? 'store-private',
  },
}));
