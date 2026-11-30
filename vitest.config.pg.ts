import 'dotenv/config';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// `pnpm test:pg`: what PGlite's single connection can't show (row locks), against
// the real PostgreSQL that TEST_DATABASE_URL names.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['tests/concurrency/**/*.pg-spec.ts'],
    // One database for every file.
    fileParallelism: false,
    hookTimeout: 30_000,
    env: {
      APP_URL: 'http://localhost:3000',
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
