import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const path = process.env["DATABASE_PATH"] ?? "src/database/sis.db";

mkdirSync(dirname(path), { recursive: true });

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/database/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: path,
  },
});
