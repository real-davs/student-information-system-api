import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/** The type injected with `@InjectDrizzle()`. */
export type Database = NodePgDatabase;
