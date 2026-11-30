import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

/**
 * The type injected with `@InjectDrizzle()`: node-postgres in the app, PGlite in
 * tests. Both are PostgreSQL databases with async queries and transactions.
 */
export type Database = PgAsyncDatabase<PgQueryResultHKT>;

/** What `database.transaction()` passes to its callback. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
