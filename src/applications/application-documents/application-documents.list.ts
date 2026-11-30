import { eq } from 'drizzle-orm';
import z from 'zod';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applicationDocumentStatus } from '../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../lib/enums/application-document-type.js';
import { defineList, filterBy } from '../../lib/list-query.js';

/** `GET /application/documents`. Whose documents is decided by `listScope`. */
export const applicationDocumentsList = defineList({
  sort: { uploadedAt: applicationDocuments.uploadedAt },
  defaultSort: '-uploadedAt',
  tiebreaker: applicationDocuments.id,
  filter: {
    status: filterBy(z.enum(applicationDocumentStatus), (status) =>
      eq(applicationDocuments.status, status),
    ),
    type: filterBy(z.enum(applicationDocumentType), (type) => eq(applicationDocuments.type, type)),
    applicationId: filterBy(z.uuid(), (id) => eq(applicationDocuments.applicationId, id)),
  },
});
