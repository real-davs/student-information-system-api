import type { applications } from '../database/schemas/applications/application.js';
import type { Application } from './entities/application.entity.js';

export const toApplication = ({
  id,
  applicantId,
  intakeSchoolYear,
  status,
  lastCompletedStep,
  consent,
  submittedAt,
}: typeof applications.$inferSelect): Application => {
  return {
    id,
    applicantId,
    intakeSchoolYear,
    status,
    lastCompletedStep,
    consent,
    submittedAt: submittedAt?.toISOString() ?? null,
  };
};
