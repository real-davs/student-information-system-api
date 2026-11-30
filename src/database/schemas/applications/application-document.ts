import { index, integer, pgEnum, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { applicationDocumentStatus } from '../../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../../lib/enums/application-document-type.js';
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
    // verifiedBy
    verifiedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    remarks: text(),
    uploadedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull(),
  },
  (table) => [index('application_documents_application_id_index').on(table.applicationId)],
);
