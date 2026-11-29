import { registerAs } from "@nestjs/config";

export default registerAs("database", () => ({
  // PostgreSQL connection string. Unused while the app runs on SQLite.
  url:
    process.env["DATABASE_URL"] ??
    "postgresql://user:password@localhost:5432/mydb",
  // SQLite database file, relative to the working directory.
  path: process.env["DATABASE_PATH"] ?? "src/database/sis.db",
}));
