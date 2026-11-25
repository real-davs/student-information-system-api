import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    root: "./",
    include: ["tests/**/*.e2e-spec.ts"],
    env: {
      DATABASE_URL: "postgresql://user:password@localhost:5432/test",
    },
  },
  plugins: [swc.vite({ module: { type: "es6" } })],
});
