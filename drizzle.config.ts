import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  // One file per table, in a folder per feature. schema.ts re-exports them all.
  schema: './src/database/schemas/**/*.ts',
  out: './src/database/migrations',
  dbCredentials: {
    url: process.env['DATABASE_URL'] || 'postgresql://sis:sis@localhost:5432/sis',
  },
});
