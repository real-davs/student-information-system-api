import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import { bigint, index, jsonb, snakeCase, text } from 'drizzle-orm/pg-core';
import { auditEvent } from '../../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../../lib/enums/audit-subject-type.js';
import { createdAt, values } from '../../database.js';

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
    event: text({ enum: values(auditEvent) }).notNull(),
    description: text().notNull(),
    subjectType: text({ enum: values(auditSubjectType) }).notNull(),
    subjectId: text().notNull(),
    causerId: text(),
    changes: jsonb().$type<AuditChanges>().notNull(),
    properties: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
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
