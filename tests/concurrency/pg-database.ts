import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool, type PoolClient } from 'pg';
import { migrationsFolder } from '../helpers/test-database.js';

/**
 * The database named by TEST_DATABASE_URL, emptied and migrated. Only a database
 * whose name ends in `_test` is accepted, because everything in it is dropped.
 */
export async function createPgDatabase() {
  const url = process.env['TEST_DATABASE_URL'];
  if (!url)
    throw new Error('Set TEST_DATABASE_URL to run the PostgreSQL tests (see .env.example).');
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL must name a database ending in _test: it gets emptied.');
  }

  const pool = new Pool({ connectionString: url, max: 10 });
  await pool.query(
    'drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public',
  );
  const database = drizzle({ client: pool });
  await migrate(database, { migrationsFolder });

  return {
    database,
    /** A connection of its own, for a transaction the code under test must wait for. */
    connect: () => pool.connect(),
    clear: async () => {
      const { rows } = await pool.query<{ name: string }>(
        "select quote_ident(tablename) as name from pg_tables where schemaname = 'public'",
      );
      await pool.query(
        `truncate ${rows.map((row) => row.name).join(', ')} restart identity cascade`,
      );
    },
    close: () => pool.end(),
  };
}

/**
 * Runs `statements` in a transaction on its own connection and keeps it open,
 * holding whatever locks they took, until `commit()`.
 */
export async function holdTransaction(connect: () => Promise<PoolClient>, statements: string) {
  const client = await connect();
  await client.query(`begin; ${statements}`);

  return {
    commit: async () => {
      try {
        await client.query('commit');
      } finally {
        client.release();
      }
    },
  };
}

/** Whether `promise` is still waiting after `ms`: it's blocked on a lock. */
export async function isWaiting(promise: Promise<unknown>, ms = 300): Promise<boolean> {
  const settled = Symbol('settled');
  const result = await Promise.race([
    promise.then(
      () => settled,
      () => settled,
    ),
    new Promise((resolve) => setTimeout(resolve, ms, 'waiting')),
  ]);
  return result === 'waiting';
}
