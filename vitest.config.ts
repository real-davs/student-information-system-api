import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    isolate: false,
    root: './',
    // Each file starts its own PGlite in beforeAll, which can take a while when many start at once.
    hookTimeout: 30_000,
    include: ['src/**/*.spec.ts'],
    env: {
      DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
      APP_URL: 'http://localhost:3000',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/**/*.spec.ts'],
    },
  },
  // Vitest's esbuild doesn't emit decorator metadata, which Nest DI needs.
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
