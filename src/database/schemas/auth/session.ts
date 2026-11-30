import { check, index, jsonb, snakeCase, text } from 'drizzle-orm/pg-core';
import { oneOf, timestampColumn } from '../../database.js';

// The next two tables belong to @nestjs/authentication. It supplies every id and
// time (ids are hashes, never raw tokens), so no column has a generated default.
// There's no foreign key to `users`: rows expire, and the package's store tests
// use user ids that match no user.
export const sessions = snakeCase.table(
  'sessions',
  {
    id: text().primaryKey(),
    userId: text().notNull(),
    createdAt: timestampColumn().notNull(),
    expiresAt: timestampColumn().notNull(),
    lastActiveAt: timestampColumn().notNull(),
    mfa: text({ enum: ['pending', 'verified'] }),
    metadata: jsonb().$type<Record<string, unknown>>(),
  },
  (table) => [
    check('sessions_mfa_check', oneOf(table.mfa, ['pending', 'verified'])),
    index('sessions_user_id_index').on(table.userId),
    index('sessions_expires_at_index').on(table.expiresAt),
  ],
);
