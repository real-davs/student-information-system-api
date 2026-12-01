import type { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';

/** Everything but `path`, the storage key, which never leaves the API. */
export const toApplicationDocument = ({
  id,
  applicationId,
  type,
  originalName,
  mimeType,
  sizeBytes,
  status,
  remarks,
  verifiedBy,
  verifiedAt,
  uploadedBy,
  uploadedAt,
  deletedAt,
  createdAt,
}: typeof applicationDocuments.$inferSelect): ApplicationDocument => ({
  id,
  applicationId,
  type,
  originalName,
  mimeType,
  sizeBytes,
  status,
  remarks,
  verifiedBy,
  verifiedAt: verifiedAt?.toISOString() ?? null,
  uploadedBy,
  uploadedAt: uploadedAt.toISOString(),
  deletedAt: deletedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
});
