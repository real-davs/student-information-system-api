import { registerAs } from '@nestjs/config';

/** The local database from compose.yaml, for development and tests. */
export const LOCAL_DATABASE_URL = 'postgresql://sis:sis@localhost:5432/sis';

export default registerAs('database', () => {
  const url = process.env['DATABASE_URL'] || undefined;
  if (!url && process.env['NODE_ENV'] === 'production') {
    throw new Error('DATABASE_URL is required in production.');
  }

  // PostgreSQL connection string.
  return { url: url ?? LOCAL_DATABASE_URL };
});
