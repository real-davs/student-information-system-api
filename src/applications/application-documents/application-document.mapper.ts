import type { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';

export const toApplicationDocument = ({
  id,
  applicationId,
  type,
  originalName,
  mimeType,
  sizeBytes,
  status,
  // verifiedBy,
  verifiedAt,
  remarks,
  // uploadedBy,
  uploadedAt,
}: typeof applicationDocuments.$inferSelect): ApplicationDocument => {
  return {
    id,
    applicationId,
    type,
    originalName,
    mimeType,
    sizeBytes,
    status,
    // verifiedBy,
    verifiedAt: verifiedAt?.toISOString() ?? null,
    remarks,
    // uploadedBy,
    uploadedAt: uploadedAt?.toISOString() ?? null,
  };
};
