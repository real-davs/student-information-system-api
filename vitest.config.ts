import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    root: "./",
    include: ["src/**/*.spec.ts"],
    env: {
      DATABASE_URL: "postgresql://user:password@localhost:5432/test",
      APP_URL: "http://localhost:3000",
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/main.ts", "src/prisma/**", "src/**/*.spec.ts"],
    },
  },
  // Vitest's esbuild doesn't emit decorator metadata, which Nest DI needs.
  plugins: [swc.vite({ module: { type: "es6" } })],
});
