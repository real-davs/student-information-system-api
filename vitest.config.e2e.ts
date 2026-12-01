import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // Worker threads start faster than the default child processes, which matters on small CI runners.
    pool: 'threads',
    root: './',
    // Builds the migrated PGlite once; each file restores a copy of it in beforeAll.
    globalSetup: ['./tests/helpers/pglite-global-setup.ts'],
    // Restoring that copy can still take a while when many files start at once.
    hookTimeout: 30_000,
    include: ['tests/**/*.e2e-spec.ts'],
    env: {
      DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
      APP_URL: 'http://localhost:3000',
      STORAGE_SIGNING_KEY: 'test-signing-key-at-least-32-characters-long',
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
