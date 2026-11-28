import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";

/** The type injected with `@InjectDrizzle()`. */
export type Database = NodeSQLiteDatabase;

/** What `database.transaction()` passes to its callback. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
