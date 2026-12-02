import { bigint, pgSequence, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';

/** One row per lock key, so a scheduled job runs on one instance. Only DrizzleLockStore uses it. */
export const locks = snakeCase.table('locks', {
  key: text().primaryKey(),
  // The holder's id; null once released.
  owner: text(),
  fencingToken: bigint({ mode: 'number' }).notNull(),
  // On the database's clock: every instance agrees on it.
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/** Fencing tokens for every key: a sequence never goes back, so they only grow. */
export const locksFencingTokenSeq = pgSequence('locks_fencing_token_seq');
