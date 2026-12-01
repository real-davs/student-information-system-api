import { eq } from 'drizzle-orm';
import z from 'zod';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applicationDocumentStatus } from '../../lib/enums/application-document-status.js';
import { applicationDocumentType } from '../../lib/enums/application-document-type.js';
import { defineList, filterBy } from '../../lib/list-query.js';
import { can } from '../../lib/permissions.js';

/** `GET /applications/:id/documents`: one application's, which the caller may see. */
export const applicationDocumentsList = defineList({
  sort: {
    type: applicationDocuments.type,
    status: applicationDocuments.status,
    createdAt: applicationDocuments.createdAt,
  },
  defaultSort: 'createdAt',
  tiebreaker: applicationDocuments.id,
  filter: {
    status: filterBy(z.enum(applicationDocumentStatus), (status) =>
      eq(applicationDocuments.status, status),
    ),
    type: filterBy(z.enum(applicationDocumentType), (type) => eq(applicationDocuments.type, type)),
  },
  trashed: {
    table: applicationDocuments,
    allowed: (caller) => can(caller, 'applicationDocuments.restore'),
  },
});
