import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inject } from 'vitest';

export const migrationsFolder = join(import.meta.dirname, '../../src/database/migrations');

let template: Blob | undefined;

/** The migrated data directory that tests/helpers/pglite-global-setup.ts saved, read once per worker. */
function loadTemplate() {
  const path = inject('pgliteTemplate');
  if (!path) {
    return undefined;
  }
  template ??= new Blob([readFileSync(path)]);
  return template;
}

/**
 * An in-memory PostgreSQL (PGlite) with the committed migrations applied. It has
 * one connection, so it can't show what row locks do: tests/concurrency does,
 * against a real server.
 */
export async function createTestDatabase() {
  const loadDataDir = loadTemplate();
  const database = drizzle({ client: new PGlite(loadDataDir ? { loadDataDir } : undefined) });
  if (!loadDataDir) {
    // No global setup ran: build the schema here, the slow way.
    await migrate(database, { migrationsFolder });
  }

  // Every app table. Drizzle's own migrations table lives in the `drizzle` schema.
  const { rows } = await database.$client.query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public'`,
  );
  const tables = rows.map(({ tablename }) => `"${tablename}"`);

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
