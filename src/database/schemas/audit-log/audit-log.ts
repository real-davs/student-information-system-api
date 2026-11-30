import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import { bigint, index, jsonb, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { auditEvent } from '../../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../../lib/enums/audit-subject-type.js';

// A new event or subject type is an `ALTER TYPE ... ADD VALUE` migration;
// removing or renaming one means rebuilding the type.
export const auditEventEnum = pgEnum('audit_event', auditEvent);
export const auditSubjectTypeEnum = pgEnum('audit_subject_type', auditSubjectType);

/** Old and new values of the columns a write changed (see AuditService). */
export type AuditChanges = {
  old?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
};

// Written only by AuditService, inside the transaction of the write it records.
// No foreign keys: entries outlive the users and records they name.
export const auditLog = snakeCase.table(
  'audit_log',
  {
    // An identity, so ids follow the order entries were written in. Numbers stay
    // far below 2^53.
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    event: auditEventEnum().notNull(),
    description: text().notNull(),
    subjectType: auditSubjectTypeEnum().notNull(),
    subjectId: text().notNull(),
    causerId: text(),
    changes: jsonb().$type<AuditChanges>().notNull(),
    properties: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_log_subject_index').on(table.subjectType, table.subjectId),
    index('audit_log_causer_id_index').on(table.causerId),
    index('audit_log_created_at_index').on(table.createdAt),
    // For `filter[applicationId]`: child records (documents, notes, decisions)
    // keep their application's id in `properties`. Queries must use the same
    // expression (`applicationIdOf`) for the index to apply.
    index('audit_log_application_id_index').on(applicationIdOf(table.properties)),
  ],
);

/** The application a child record's entry names, from `properties`. */
export function applicationIdOf(properties: SQLWrapper): SQL<string | null> {
  return sql<string | null>`(${properties} ->> 'applicationId')`;
}
