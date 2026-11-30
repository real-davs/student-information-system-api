import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  real,
  snakeCase,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';
import { randomUUID } from 'node:crypto';
import { applicationDocumentStatus } from '../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../lib/enums/application-document-type.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { civilStatus } from '../lib/enums/civil-status.js';
import { gender } from '../lib/enums/gender.js';
import { role } from '../lib/enums/role.js';

/** The enum's values as the non-empty tuple that `text({ enum })` expects. */
const values = <T extends Record<string, string>>(enumObject: T) =>
  // Object.values() can't say the array is non-empty.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Object.values(enumObject) as [T[keyof T], ...T[keyof T][]];

// `text({ enum })` only narrows the TypeScript type, so a check enforces it too.
// Pass constants only: `sql.raw` must never receive user input.
const oneOf = (column: AnySQLiteColumn, allowed: string[]) =>
  sql`${column} in (${sql.raw(allowed.map((value) => `'${value}'`).join(', '))})`;

// The primary key is declared on each table: SQLite allows NULL in a text primary
// key, and drizzle-kit leaves out NOT NULL when `.primaryKey()` is on the column.
const id = () =>
  text()
    .notNull()
    .$defaultFn(() => randomUUID());

// SQLite has no date type: stored as UTC milliseconds since the Unix epoch.
const timestampColumn = () => integer({ mode: 'timestamp_ms' });

const createdAt = () =>
  timestampColumn()
    .notNull()
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`);

/** Set when soft-deleted: the row leaves normal lists and lookups (see lib/lifecycle.ts). */
export const deletedAt = () => timestampColumn();

/** Set while deactivated: the row stays visible but can't be used for anything new. */
export const deactivatedAt = () => timestampColumn();

// Set by the app, not by the database.
const updatedAt = () =>
  timestampColumn()
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

export const users = snakeCase.table(
  'users',
  {
    id: id(),
    email: text().notNull().unique(),
    name: text().notNull(),
    // Null until a staff-created account sets one through its welcome link.
    password: text(),
    emailVerifiedAt: timestampColumn(),
    deactivatedAt: timestampColumn(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.id] })],
);

export const userRoles = snakeCase.table(
  'user_roles',
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: values(role) }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    check('user_roles_role_check', oneOf(table.role, values(role))),
  ],
);

export const applicants = snakeCase.table(
  'applicants',
  {
    id: id(),
    userId: text()
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    firstName: text().notNull(),
    middleName: text(),
    lastName: text().notNull(),
    suffix: text(),
    gender: text({ enum: values(gender) }).notNull(),
    birthDate: text().notNull(),
    civilStatus: text({ enum: values(civilStatus) }).notNull(),
    email: text().notNull().unique(),
    contactNumber: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    check('applicants_gender_check', oneOf(table.gender, values(gender))),
    check('applicants_civil_status_check', oneOf(table.civilStatus, values(civilStatus))),
  ],
);

export const applications = snakeCase.table(
  'applications',
  {
    id: id(),
    applicantId: text()
      .notNull()
      .references(() => applicants.id, { onDelete: 'restrict' }),
    // courseId
    intakeSchoolYear: integer().notNull(),
    status: text({ enum: values(applicationStatus) }).notNull(),
    lastCompletedStep: integer().notNull().default(0),
    submittedAt: timestampColumn(),
    consent: integer({ mode: 'boolean' }).notNull(),
    // createdBy
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    unique().on(table.applicantId, table.intakeSchoolYear),
    check('applications_status_check', oneOf(table.status, values(applicationStatus))),
  ],
);

export const applicationDocuments = snakeCase.table(
  'application_documents',
  {
    id: id(),
    applicationId: text()
      .notNull()
      .references(() => applications.id, { onDelete: 'restrict' }),
    type: text({ enum: values(applicationDocumentType) }).notNull(),
    originalName: text().notNull(),
    path: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: integer().notNull(),
    status: text({ enum: values(applicationDocumentStatus) }).notNull(),
    // verifiedBy
    verifiedAt: timestampColumn(),
    remarks: text(),
    uploadedAt: timestampColumn().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    index('application_documents_application_id_index').on(table.applicationId),
    check('application_documents_type_check', oneOf(table.type, values(applicationDocumentType))),
    check(
      'application_documents_status_check',
      oneOf(table.status, values(applicationDocumentStatus)),
    ),
  ],
);

// Codes and names stay unique across soft-deleted rows: a deleted department is
// restored, not created again.
export const departments = snakeCase.table(
  'departments',
  {
    id: id(),
    code: text().notNull().unique(),
    name: text().notNull().unique(),
    // A person heads at most one department. Set only by assign-head (T11).
    headUserId: text()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    officeLocation: text(),
    // The logo's storage key: saved, never returned.
    logoPath: text(),
    deactivatedAt: deactivatedAt(),
    deletedAt: deletedAt(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.id] })],
);

// Codes stay unique across soft-deleted rows, as with departments.
export const courses = snakeCase.table(
  'courses',
  {
    id: id(),
    departmentId: text()
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(),
    // The full name, never the abbreviation.
    name: text().notNull(),
    deactivatedAt: deactivatedAt(),
    deletedAt: deletedAt(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    index('courses_department_id_index').on(table.departmentId),
  ],
);

export const subjects = snakeCase.table(
  'subjects',
  {
    id: id(),
    // Null means shared (general education, PE, NSTP): in every department's list.
    departmentId: text().references(() => departments.id, { onDelete: 'restrict' }),
    code: text().notNull().unique(),
    title: text().notNull(),
    // Units have one decimal place. `units` is lecture plus laboratory, set on save.
    lectureUnits: real().notNull(),
    laboratoryUnits: real().notNull(),
    units: real().notNull(),
    // False for PE and NSTP, which don't count toward the unit limit.
    countsTowardLoad: integer({ mode: 'boolean' }).notNull().default(true),
    deactivatedAt: deactivatedAt(),
    deletedAt: deletedAt(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    index('subjects_department_id_index').on(table.departmentId),
    check(
      'subjects_units_check',
      sql`${table.lectureUnits} between 0 and 99 and ${table.laboratoryUnits} between 0 and 99 and ${table.units} > 0`,
    ),
  ],
);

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
    // An integer, so ids follow the order entries were written in.
    id: integer().primaryKey({ autoIncrement: true }),
    event: text({ enum: values(auditEvent) }).notNull(),
    description: text().notNull(),
    subjectType: text({ enum: values(auditSubjectType) }).notNull(),
    subjectId: text().notNull(),
    causerId: text(),
    changes: text({ mode: 'json' }).$type<AuditChanges>().notNull(),
    properties: text({ mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (table) => [
    index('audit_log_subject_index').on(table.subjectType, table.subjectId),
    index('audit_log_causer_id_index').on(table.causerId),
    index('audit_log_created_at_index').on(table.createdAt),
    // For `filter[applicationId]`: child records (documents, notes, decisions)
    // keep their application's id in `properties`.
    index('audit_log_application_id_index').on(
      sql`json_extract(${table.properties}, '$.applicationId')`,
    ),
  ],
);

// The next two tables belong to @nestjs/authentication. It supplies every id and
// time (ids are hashes, never raw tokens), so no column has a generated default.
// There's no foreign key to `users`: rows expire, and the package's store tests
// use user ids that match no user.
export const sessions = snakeCase.table(
  'sessions',
  {
    id: text().notNull(),
    userId: text().notNull(),
    createdAt: timestampColumn().notNull(),
    expiresAt: timestampColumn().notNull(),
    lastActiveAt: timestampColumn().notNull(),
    mfa: text({ enum: ['pending', 'verified'] }),
    metadata: text({ mode: 'json' }).$type<Record<string, unknown>>(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    check('sessions_mfa_check', oneOf(table.mfa, ['pending', 'verified'])),
    index('sessions_user_id_index').on(table.userId),
    index('sessions_expires_at_index').on(table.expiresAt),
  ],
);

export const emailTokens = snakeCase.table(
  'email_tokens',
  {
    id: text().notNull(),
    purpose: text({ enum: ['password-reset', 'email-verification'] }).notNull(),
    userId: text().notNull(),
    email: text().notNull(),
    fingerprint: text(),
    createdAt: timestampColumn().notNull(),
    expiresAt: timestampColumn().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    check(
      'email_tokens_purpose_check',
      oneOf(table.purpose, ['password-reset', 'email-verification']),
    ),
    index('email_tokens_user_id_purpose_index').on(table.userId, table.purpose),
    index('email_tokens_expires_at_index').on(table.expiresAt),
  ],
);
