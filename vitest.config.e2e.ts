import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    // Each file starts its own PGlite in beforeAll, which can take a while when many start at once.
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
