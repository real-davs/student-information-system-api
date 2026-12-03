import { and, desc, eq } from 'drizzle-orm';
import type { Transaction } from '../../database/database.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import {
  applicationDocumentStatus,
  type ApplicationDocumentStatusEnum,
} from '../../lib/enums/application-document-status.js';
import {
  applicationDocumentType,
  type ApplicationDocumentTypeEnum,
} from '../../lib/enums/application-document-type.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { RuleViolation } from '../../lib/rule-violation.js';

/** The types every applicant must have verified before admission. */
export const requiredDocumentTypes: readonly ApplicationDocumentTypeEnum[] = [
  applicationDocumentType.Identification,
  applicationDocumentType.Transcript,
  applicationDocumentType.Photo,
];

/** The status of the latest live document of each type the application has. */
export const latestDocumentStatuses = async (
  tx: Transaction,
  applicationId: string,
): Promise<Map<ApplicationDocumentTypeEnum, ApplicationDocumentStatusEnum>> => {
  const rows = await tx
    .selectDistinctOn([applicationDocuments.type], {
      type: applicationDocuments.type,
      status: applicationDocuments.status,
    })
    .from(applicationDocuments)
    .where(
      and(eq(applicationDocuments.applicationId, applicationId), notDeleted(applicationDocuments)),
    )
    .orderBy(
      applicationDocuments.type,
      desc(applicationDocuments.createdAt),
      desc(applicationDocuments.id),
    );

  return new Map(rows.map(({ type, status }) => [type, status]));
};

/**
 * Throws unless every required type's latest document is verified, and so is the
 * latest of any other type there is. The caller has locked the application, which
 * every document write locks first, so nothing changes meanwhile.
 */
export const requireVerifiedDocuments = async (
  tx: Transaction,
  applicationId: string,
): Promise<void> => {
  const latest = await latestDocumentStatuses(tx, applicationId);
  const documents = Object.values(applicationDocumentType).flatMap((type) => {
    const status = latest.get(type) ?? (requiredDocumentTypes.includes(type) ? 'missing' : null);
    return status === null || status === applicationDocumentStatus.Verified
      ? []
      : [{ type, status }];
  });

  if (documents.length > 0) {
    throw new RuleViolation(
      ruleCode.DocumentsNotVerified,
      'Some application documents are missing or not verified.',
      { documents },
    );
  }
};
