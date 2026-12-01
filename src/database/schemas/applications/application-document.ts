import { index, integer, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { applicationDocumentStatus } from '../../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../../lib/enums/application-document-type.js';
import { users } from '../users/user.js';
import { applications } from './application.js';

export const applicationDocumentTypeEnum = pgEnum(
  'application_document_type',
  applicationDocumentType,
);
export const applicationDocumentStatusEnum = pgEnum(
  'application_document_status',
  applicationDocumentStatus,
);

export const applicationDocuments = snakeCase.table(
  'application_documents',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    applicationId: text()
      .notNull()
      .references(() => applications.id, { onDelete: 'restrict' }),
    type: applicationDocumentTypeEnum().notNull(),
    originalName: text().notNull(),
    path: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: integer().notNull(),
    status: applicationDocumentStatusEnum().notNull(),
    // The verifier's remarks, written for the applicant to read.
    remarks: text(),
    verifiedBy: text().references(() => users.id, { onDelete: 'restrict' }),
    verifiedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    uploadedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // When the file arrived. The same as `createdAt` while the API receives the
    // file with the request; they part if uploads ever go straight to storage.
    uploadedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
  },
  // By application and type, for the latest document of a type.
  (table) => [
    index('application_documents_application_id_type_index').on(table.applicationId, table.type),
  ],
);
