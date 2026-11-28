import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  integer,
  smallint,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { applicationDocumentStatus } from "../lib/enums/application-document-status.js";
import { applicationDocumentType } from "../lib/enums/application-document-type.js";
import { applicationStatus } from "../lib/enums/application-status.js";
import { civilStatus } from "../lib/enums/civil-status.js";
import { gender } from "../lib/enums/gender.js";

/** The enum's values as the non-empty tuple that `text({ enum })` expects. */
const values = <T extends Record<string, string>>(enumObject: T) =>
  Object.values(enumObject) as [T[keyof T], ...T[keyof T][]];

// `text({ enum })` only narrows the TypeScript type, so a check enforces it too.
// Pass constants only: `sql.raw` must never receive user input.
const oneOf = (column: AnyPgColumn, allowed: string[]) =>
  sql`${column} in (${sql.raw(allowed.map((value) => `'${value}'`).join(", "))})`;

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => randomUUID());

const timestampColumn = () =>
  timestamp({ precision: 3, withTimezone: true, mode: "date" });

const createdAt = () => timestampColumn().notNull().defaultNow();

// Set by the app, not by the database.
const updatedAt = () =>
  timestampColumn()
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

export const users = snakeCase.table("users", {
  id: id(),
  email: text().notNull().unique(),
  name: text().notNull(),
  password: text().notNull(),
  emailVerifiedAt: timestampColumn(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const applicants = snakeCase.table(
  "applicants",
  {
    id: id(),
    // userId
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
    check("applicants_gender_check", oneOf(table.gender, values(gender))),
    check(
      "applicants_civil_status_check",
      oneOf(table.civilStatus, values(civilStatus)),
    ),
  ],
);

export const applications = snakeCase.table(
  "applications",
  {
    id: id(),
    // applicantId
    // courseId
    intakeSchoolYear: smallint().notNull().unique(),
    status: text({ enum: values(applicationStatus) }).notNull(),
    lastCompletedStep: smallint().notNull().default(0),
    submittedAt: timestampColumn().notNull(),
    consent: boolean().notNull(),
    // createdBy
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "applications_status_check",
      oneOf(table.status, values(applicationStatus)),
    ),
  ],
);

export const applicationDocuments = snakeCase.table(
  "application_documents",
  {
    id: id(),
    // applicationId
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
    check(
      "application_documents_type_check",
      oneOf(table.type, values(applicationDocumentType)),
    ),
    check(
      "application_documents_status_check",
      oneOf(table.status, values(applicationDocumentStatus)),
    ),
  ],
);
