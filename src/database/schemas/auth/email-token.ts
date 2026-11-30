import { check, index, snakeCase, text } from 'drizzle-orm/pg-core';
import { oneOf, timestampColumn } from '../../database.js';

/** Password reset and email verification links (see session.ts). */
export const emailTokens = snakeCase.table(
  'email_tokens',
  {
    id: text().primaryKey(),
    purpose: text({ enum: ['password-reset', 'email-verification'] }).notNull(),
    userId: text().notNull(),
    email: text().notNull(),
    fingerprint: text(),
    createdAt: timestampColumn().notNull(),
    expiresAt: timestampColumn().notNull(),
  },
  (table) => [
    check(
      'email_tokens_purpose_check',
      oneOf(table.purpose, ['password-reset', 'email-verification']),
    ),
    index('email_tokens_user_id_purpose_index').on(table.userId, table.purpose),
    index('email_tokens_expires_at_index').on(table.expiresAt),
  ],
);
