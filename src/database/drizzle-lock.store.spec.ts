import { LocksStorage } from '@nestjs/locks';
import { lockStoreContract } from '@nestjs/locks/testing';
import { sql } from 'drizzle-orm';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { DrizzleLockStore } from './drizzle-lock.store.js';
import { locks } from './schemas/locks/lock.js';

describe('DrizzleLockStore', () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  const cases = lockStoreContract(() => new DrizzleLockStore(testDatabase.database, new LocksStorage()), {
    // Instead of waiting, every lock expires that much sooner.
    advanceTime: (ms) =>
      testDatabase.database
        .update(locks)
        .set({ expiresAt: sql`${locks.expiresAt} - ${ms} * interval '1 millisecond'` }),
  });
  it.each(cases)('$name', async ({ run }) => {
    await expect(run()).resolves.toBeUndefined();
  });
});
