// Usage: pnpm build && pnpm database:migrate:prod
// Applies the migrations in dist/database/migrations to DATABASE_URL. It needs only the
// production dependencies, so the Docker image runs it instead of drizzle-kit.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import databaseConfig from '../config/database.js';

let url: string;
try {
  // The app's own rules: DATABASE_URL is required in production.
  ({ url } = databaseConfig());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const db = drizzle({ connection: { connectionString: url } });

try {
  await migrate(db, { migrationsFolder: join(import.meta.dirname, '../database/migrations') });
  console.log('The migrations are applied.');
} catch (error) {
  // The whole error: Drizzle keeps the PostgreSQL error in `cause`, and a refused
  // connection can be an AggregateError with an empty message.
  console.error('The migrations failed:', error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
