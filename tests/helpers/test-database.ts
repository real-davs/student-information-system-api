import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { join } from 'node:path';
import {
  applicants,
  applicationDocuments,
  applications,
  auditLog,
  courses,
  departments,
  emailTokens,
  sessions,
  subjects,
  userRoles,
  users,
} from '../../src/database/schema.js';

/** An in-memory SQLite database with the committed migrations applied. */
export async function createTestDatabase() {
  const database = drizzle({ connection: ':memory:' });
  migrate(database, {
    migrationsFolder: join(import.meta.dirname, '../../drizzle'),
  });

  return {
    database,
    clear: async () => {
      for (const table of [
        // Children first: their foreign keys restrict deleting a parent.
        applicationDocuments,
        applications,
        applicants,
        subjects,
        courses,
        // Its head is a user.
        departments,
        userRoles,
        users,
        sessions,
        emailTokens,
        auditLog,
      ]) {
        await database.delete(table);
      }
    },
    close: async () => database.$client.close(),
  };
}
