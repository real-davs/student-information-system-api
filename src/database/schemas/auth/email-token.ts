import { index, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';

export const emailTokenPurposeEnum = pgEnum('email_token_purpose', [
  'password-reset',
  'email-verification',
]);

/** Password reset and email verification links (see session.ts). */
export const emailTokens = snakeCase.table(
  'email_tokens',
  {
    id: text().primaryKey(),
    purpose: emailTokenPurposeEnum().notNull(),
    userId: text().notNull(),
    email: text().notNull(),
    fingerprint: text(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
    expiresAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
  },
  (table) => [
    index('email_tokens_user_id_purpose_index').on(table.userId, table.purpose),
    index('email_tokens_expires_at_index').on(table.expiresAt),
  ],
);
