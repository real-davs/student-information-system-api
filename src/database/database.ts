import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

/**
 * The type injected with `@InjectDrizzle()`: node-postgres in the app, PGlite in
 * tests. Both are PostgreSQL databases with async queries and transactions.
 */
export type Database = PgAsyncDatabase<PgQueryResultHKT>;

/** What `database.transaction()` passes to its callback. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** The enum's values as the non-empty tuple that `text({ enum })` expects. */
export const values = <T extends Record<string, string>>(enumObject: T) =>
  // Object.values() can't say the array is non-empty.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Object.values(enumObject) as [T[keyof T], ...T[keyof T][]];

// `text({ enum })` only narrows the TypeScript type, so a check enforces it too.
// Pass constants only: `sql.raw` must never receive user input.
export const oneOf = (column: AnyPgColumn, allowed: string[]) =>
  sql`${column} in (${sql.raw(allowed.map((value) => `'${value}'`).join(', '))})`;

/**
 * Ids are UUIDs stored as text: an id in a URL that isn't a UUID is then just
 * not found, where a `uuid` column would reject it with a database error.
 */
export const id = () =>
  text()
    .notNull()
    .$defaultFn(() => randomUUID());

/** A point in time, to the millisecond (what a JavaScript Date holds). */
export const timestampColumn = () => timestamp({ withTimezone: true, precision: 3, mode: 'date' });

/** The start of the transaction that wrote the row. */
export const createdAt = () => timestampColumn().notNull().defaultNow();

/** Set by the app, not by the database. */
export const updatedAt = () =>
  timestampColumn()
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

/** Set when soft-deleted: the row leaves normal lists and lookups (see lib/lifecycle.ts). */
export const deletedAt = () => timestampColumn();

/** Set while deactivated: the row stays visible but can't be used for anything new. */
export const deactivatedAt = () => timestampColumn();
