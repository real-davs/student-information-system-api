import type { applications } from '../database/schemas/applications/application.js';
import type { Application } from './entities/application.entity.js';

export const toApplication = ({
  id,
  applicantId,
  courseId,
  intakeSchoolYear,
  status,
  lastCompletedStep,
  submittedAt,
  consentGivenAt,
  createdBy,
  createdAt,
  deletedAt,
}: typeof applications.$inferSelect): Application => {
  return {
    id,
    applicantId,
    courseId,
    intakeSchoolYear,
    status,
    lastCompletedStep,
    submittedAt: submittedAt?.toISOString() ?? null,
    consentGivenAt: consentGivenAt?.toISOString() ?? null,
    createdBy,
    createdAt: createdAt.toISOString(),
    deletedAt: deletedAt?.toISOString() ?? null,
  };
};
