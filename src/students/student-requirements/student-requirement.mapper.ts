import type { requirements } from '../../database/schemas/catalog/requirement.js';
import type { requirementReviews } from '../../database/schemas/students/requirement-review.js';
import type { requirementUploads } from '../../database/schemas/students/requirement-upload.js';
import type { StudentRequirementRow } from '../student-requirements.js';
import type { RequirementReview } from './entities/requirement-review.entity.js';
import type { RequirementUpload } from './entities/requirement-upload.entity.js';
import type { StudentRequirement } from './entities/student-requirement.entity.js';
import { toRequirement } from '../../requirements/requirement.mapper.js';

type UploadRow = typeof requirementUploads.$inferSelect;
type ReviewRow = typeof requirementReviews.$inferSelect;

/** Everything but `path`, the storage key, which never leaves the API. */
export const toRequirementUpload = ({
  id,
  studentRequirementId,
  originalName,
  mimeType,
  sizeBytes,
  uploadedBy,
  createdAt,
}: UploadRow): RequirementUpload => ({
  id,
  studentRequirementId,
  originalName,
  mimeType,
  sizeBytes,
  uploadedBy,
  createdAt: createdAt.toISOString(),
});

export const toRequirementReview = ({
  id,
  studentRequirementId,
  decision,
  remarks,
  reviewedBy,
  createdAt,
}: ReviewRow): RequirementReview => ({
  id,
  studentRequirementId,
  decision,
  remarks,
  reviewedBy,
  createdAt: createdAt.toISOString(),
});

export const toStudentRequirement = (
  { id, studentId, requirementId, status, createdAt }: StudentRequirementRow,
  item: typeof requirements.$inferSelect,
  latestUpload: UploadRow | undefined,
  latestReview: ReviewRow | undefined,
): StudentRequirement => ({
  id,
  studentId,
  requirementId,
  status,
  requirement: toRequirement(item),
  latestUpload: latestUpload ? toRequirementUpload(latestUpload) : null,
  latestReview: latestReview ? toRequirementReview(latestReview) : null,
  createdAt: createdAt.toISOString(),
});
