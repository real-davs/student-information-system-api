import { LocksStorage } from '@nestjs/locks';
import { lockStoreContract } from '@nestjs/locks/testing';
import { DrizzleLockStore } from '../../src/database/drizzle-lock.store.js';
import { createPgDatabase } from './pg-database.js';

/** The package's own contract, with callers that really overlap. */
describe('DrizzleLockStore (PostgreSQL)', () => {
  let pg: Awaited<ReturnType<typeof createPgDatabase>>;

  beforeAll(async () => {
    pg = await createPgDatabase();
  });

  afterAll(async () => {
    await pg.close();
  });

  const cases = lockStoreContract(() => new DrizzleLockStore(pg.database, new LocksStorage()), {
    concurrent: true,
  });
  it.each(cases)('$name', { timeout: 30_000 }, async ({ run }) => {
    await expect(run()).resolves.toBeUndefined();
  });
});
