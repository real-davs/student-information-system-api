import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { join } from "node:path";
import type { Database } from "../../src/database/database.js";

/** An in-process PostgreSQL with the committed migrations applied. */
export async function createTestDatabase() {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, {
    migrationsFolder: join(import.meta.dirname, "../../drizzle"),
  });

  return {
    // The query API is the same as node-postgres; only the driver differs.
    database: database as unknown as Database,
    clear: async () => {
      await database.execute(
        sql`truncate users, applicants, applications, application_documents`,
      );
    },
    close: () => client.close(),
  };
}
