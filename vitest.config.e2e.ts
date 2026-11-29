import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['tests/**/*.e2e-spec.ts'],
    env: {
      DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
      DATABASE_PATH: ':memory:',
      APP_URL: 'http://localhost:3000',
      STORAGE_SIGNING_KEY: 'test-signing-key-at-least-32-characters-long',
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
