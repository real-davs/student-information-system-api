import { index, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { applicationDecision } from '../../../lib/enums/application-decision.js';
import { users } from '../users/user.js';
import { applications } from './application.js';

export const applicationDecisionEnum = pgEnum('application_decision', applicationDecision);

/** Append-only: no update, no delete. The application's status mirrors the latest one. */
export const applicationDecisions = snakeCase.table(
  'application_decisions',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    applicationId: text()
      .notNull()
      .references(() => applications.id, { onDelete: 'restrict' }),
    decision: applicationDecisionEnum().notNull(),
    // Internal: applicants never see it. Required for a rejection.
    reason: text(),
    decidedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    decidedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
  },
  // An application's decisions, newest first.
  (table) => [
    index('application_decisions_application_id_decided_at_index').on(
      table.applicationId,
      table.decidedAt,
    ),
  ],
);
