import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { join } from 'node:path';
import * as schema from '../../src/database/schema.js';

export const migrationsFolder = join(import.meta.dirname, '../../src/database/migrations');

const tables = Object.values(schema)
  .filter((value) => is(value, PgTable))
  .map((table) => `"${getTableName(table)}"`);

/**
 * An in-memory PostgreSQL (PGlite) with the committed migrations applied. It has
 * one connection, so it can't show what row locks do: tests/concurrency does,
 * against a real server.
 */
export async function createTestDatabase() {
  const database = drizzle();
  await migrate(database, { migrationsFolder });

  return {
    database,
    // Every table at once, so foreign keys don't decide the order. Audit ids start at 1 again.
    clear: async () => {
      await database.$client.exec(`truncate ${tables.join(', ')} restart identity cascade`);
    },
    close: async () => database.$client.close(),
  };
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
