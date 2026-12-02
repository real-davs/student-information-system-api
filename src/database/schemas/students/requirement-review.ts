import { sql } from 'drizzle-orm';
import { index, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { requirementReviewDecision } from '../../../lib/enums/requirement-review-decision.js';
import { users } from '../users/user.js';
import { studentRequirements } from './student-requirement.js';

export const requirementReviewDecisionEnum = pgEnum(
  'requirement_review_decision',
  requirementReviewDecision,
);

/** The registrar's decisions on a student's requirement. Append-only: no update, no delete. */
export const requirementReviews = snakeCase.table(
  'requirement_reviews',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    studentRequirementId: text()
      .notNull()
      .references(() => studentRequirements.id, { onDelete: 'restrict' }),
    decision: requirementReviewDecisionEnum().notNull(),
    // Required for a waiver.
    remarks: text(),
    reviewedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Not now(): see requirement_uploads.
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  // A requirement's reviews, newest first.
  (table) => [
    index('requirement_reviews_student_requirement_id_created_at_index').on(
      table.studentRequirementId,
      table.createdAt,
    ),
  ],
);
