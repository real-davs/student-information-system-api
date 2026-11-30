import { index, jsonb, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';

export const sessionMfaEnum = pgEnum('session_mfa', ['pending', 'verified']);

// The next two tables belong to @nestjs/authentication. It supplies every id and
// time (ids are hashes, never raw tokens), so no column has a generated default.
// There's no foreign key to `users`: rows expire, and the package's store tests
// use user ids that match no user.
export const sessions = snakeCase.table(
  'sessions',
  {
    id: text().primaryKey(),
    userId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
    expiresAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
    lastActiveAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
    mfa: sessionMfaEnum(),
    metadata: jsonb().$type<Record<string, unknown>>(),
  },
  (table) => [
    index('sessions_user_id_index').on(table.userId),
    index('sessions_expires_at_index').on(table.expiresAt),
  ],
);
