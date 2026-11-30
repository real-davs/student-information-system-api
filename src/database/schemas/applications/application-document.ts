import { check, index, integer, snakeCase, text } from 'drizzle-orm/pg-core';
import { applicationDocumentStatus } from '../../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../../lib/enums/application-document-type.js';
import { id, oneOf, timestampColumn, values } from '../../database.js';
import { applications } from './application.js';

export const applicationDocuments = snakeCase.table(
  'application_documents',
  {
    id: id().primaryKey(),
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
    index('application_documents_application_id_index').on(table.applicationId),
    check('application_documents_type_check', oneOf(table.type, values(applicationDocumentType))),
    check(
      'application_documents_status_check',
      oneOf(table.status, values(applicationDocumentStatus)),
    ),
  ],
);
