import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { RecordAccess } from '../../lib/record-access.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { type AuditEntry, AuditService } from '../../audit-log/audit.service.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applications } from '../../database/schemas/applications/application.js';
import { applicationDocumentStatus } from '../../lib/enums/application-document-status.js';
import { applicationStatus } from '../../lib/enums/application-status.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { forceDelete, lockRow, notDeleted, restore, softDelete } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined } from '../../lib/utils.js';
import { requireDraft } from '../require-draft.js';
import { toApplicationDocument } from './application-document.mapper.js';
import { latestDocumentStatuses, requiredDocumentTypes } from './latest-documents.js';

type Row = typeof applicationDocuments.$inferSelect;

export type CreateApplicationDocumentInput = Pick<
  ApplicationDocument,
  'applicationId' | 'type' | 'originalName' | 'mimeType' | 'sizeBytes' | 'uploadedBy'
> & { path: string }; // The storage key: saved, never returned.

/**
 * `replacementOnly`: after submission, accept only a replacement for a rejected
 * document or a missing required one, as for the owner. Staff upload any document while undecided.
 */
export type CreateOptions = { replacementOnly: boolean };

export type VerifyApplicationDocumentInput = Pick<ApplicationDocument, 'status' | 'remarks'> & {
  verifiedBy: string;
};

/** A document as the service sees it: with its application's access facts and storage key. */
export type FoundApplicationDocument = {
  record: ApplicationDocument;
  access: RecordAccess;
  /** The stored file's: for the service, never for a response. */
  key: string;
};

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

const decided: ReadonlySet<string> = new Set([
  applicationStatus.Admitted,
  applicationStatus.Rejected,
]);

/**
 * Locks the application, as `requireDraft()` does, so an upload and a submit, or
 * two uploads, take turns. Then refuses what its status doesn't allow.
 */
const requireUploadable = async (
  tx: Transaction,
  { applicationId, type }: Pick<CreateApplicationDocumentInput, 'applicationId' | 'type'>,
  { replacementOnly }: CreateOptions,
) => {
  const application = await lockRow(tx, applications, applicationId);
  if (!application || application.deletedAt !== null) {
    throw new NotFoundException('Application not found');
  }

  if (decided.has(application.status)) {
    throw new RuleViolation(ruleCode.ApplicationDecided, 'The application has been decided.');
  }
  if (application.status === applicationStatus.Draft || !replacementOnly) return;

  const latest = (await latestDocumentStatuses(tx, applicationId)).get(type);
  // A required type left out of the submitted application can still be added.
  if (latest === undefined && requiredDocumentTypes.includes(type)) return;
  if (latest !== applicationDocumentStatus.Rejected) {
    throw new RuleViolation(
      ruleCode.ReplacementNotAllowed,
      'The application is submitted: only a rejected document can be replaced, or a missing one added.',
    );
  }
};

/**
 * The document of this application, locked, after locking the application (as
 * on submit) and checking it's a draft when asked to. A soft-deleted document
 * counts as missing unless `trashed`.
 */
const findForWrite = async (
  tx: Transaction,
  applicationId: string,
  id: string,
  { requireOpen, trashed = false }: WriteOptions & { trashed?: boolean },
): Promise<Row | undefined> => {
  if (requireOpen) await requireDraft(tx, applicationId);
  else {
    const application = await lockRow(tx, applications, applicationId);
    if (!application || application.deletedAt !== null) return undefined;
  }

  const row = await lockRow(tx, applicationDocuments, id);
  if (!row || row.applicationId !== applicationId) return undefined;

  return trashed || row.deletedAt === null ? row : undefined;
};

/**
 * Admission was based on the documents, so they can't change after it. Only a
 * force delete may follow, such as for a request to erase the files. Call it after `findForWrite`, which locks the application.
 */
const requireNotAdmitted = async (tx: Transaction, applicationId: string): Promise<void> => {
  const application = await lockRow(tx, applications, applicationId);
  if (application?.status === applicationStatus.Admitted) {
    throw new RuleViolation(ruleCode.ApplicationDecided, 'The application has been decided.');
  }
};

@Injectable()
export class ApplicationDocumentsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /** Every entry names the application, for its history (`filter[applicationId]`). */
  private record(
    tx: Transaction,
    row: Row,
    entry: Pick<AuditEntry, 'event' | 'description' | 'old' | 'attributes'>,
  ) {
    return this.audit.record(tx, {
      ...entry,
      subject: { type: auditSubjectType.ApplicationDocument, id: row.id },
      properties: { applicationId: row.applicationId },
    });
  }

  /** A pending document, when the application's status allows it (see `requireUploadable`). */
  async create(
    {
      applicationId,
      type,
      originalName,
      path,
      mimeType,
      sizeBytes,
      uploadedBy,
    }: CreateApplicationDocumentInput,
    options: CreateOptions,
  ): Promise<ApplicationDocument> {
    return this.database.transaction(async (tx) => {
      await requireUploadable(tx, { applicationId, type }, options);

      const rows = await tx
        .insert(applicationDocuments)
        .values({
          applicationId,
          type,
          originalName,
          path,
          mimeType,
          sizeBytes,
          status: applicationDocumentStatus.Pending,
          uploadedBy,
          // The file came with the request: the transaction's time, as `createdAt`.
          uploadedAt: sql`now()`,
        })
        .returning();
      const row = defined(rows[0]);
      await this.record(tx, row, {
        event: auditEvent.Created,
        description: 'Uploaded application document',
        attributes: row,
      });

      return toApplicationDocument(row);
    });
  }

  /** One page of one application's documents. `window.where` hides soft-deleted ones unless asked for. */
  async findAll(applicationId: string, window: ListWindow): Promise<Page<ApplicationDocument>> {
    const where = and(eq(applicationDocuments.applicationId, applicationId), window.where);

    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(applicationDocuments)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(applicationDocuments).where(where),
    ]);

    return toPage(
      rows.map((row) => toApplicationDocument(row)),
      defined(totals[0]).total,
      window,
    );
  }

  /**
   * A live document of this application; one of another application, or of a
   * soft-deleted application, is missing.
   */
  async findById(applicationId: string, id: string): Promise<FoundApplicationDocument | null> {
    const [row] = await this.database
      .select()
      .from(applicationDocuments)
      .where(
        and(
          eq(applicationDocuments.id, id),
          eq(applicationDocuments.applicationId, applicationId),
          notDeleted(applicationDocuments),
        ),
      )
      .limit(1);
    if (!row) return null;

    const access = await this.findApplicationAccess(applicationId);

    return access ? { record: toApplicationDocument(row), access, key: row.path } : null;
  }

  async findApplicationAccess(applicationId: string): Promise<RecordAccess | null> {
    const [row] = await this.database
      .select({ ownerId: applicants.userId, status: applications.status })
      .from(applications)
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .where(and(eq(applications.id, applicationId), notDeleted(applications)))
      .limit(1);

    return row
      ? {
          ownerId: row.ownerId,
          open: row.status === applicationStatus.Draft,
        }
      : null;
  }

  /** Records the check. Called again, it corrects it, and the audit entry keeps the old values. */
  async verify(
    applicationId: string,
    id: string,
    { status, remarks, verifiedBy }: VerifyApplicationDocumentInput,
  ): Promise<ApplicationDocument | null> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, applicationId, id, { requireOpen: false });
      if (!current) return null;
      await requireNotAdmitted(tx, applicationId);

      const rows = await tx
        .update(applicationDocuments)
        .set({ status, remarks, verifiedBy, verifiedAt: new Date() })
        .where(eq(applicationDocuments.id, id))
        .returning();
      const row = defined(rows[0]);
      const rejected = status === applicationDocumentStatus.Rejected;
      await this.record(tx, row, {
        event: rejected ? auditEvent.Rejected : auditEvent.Verified,
        description: rejected ? 'Rejected application document' : 'Verified application document',
        old: current,
        attributes: row,
      });

      return toApplicationDocument(row);
    });
  }

  /** Soft delete, keeping the file. `false` when missing or already deleted. */
  async delete(applicationId: string, id: string, options: WriteOptions): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, applicationId, id, options);
      if (!current) return false;
      await requireNotAdmitted(tx, applicationId);
      if (!(await softDelete(tx, applicationDocuments, id))) return false;

      await this.record(tx, current, {
        event: auditEvent.Deleted,
        description: 'Deleted application document',
        old: current,
        attributes: defined(await lockRow(tx, applicationDocuments, id)),
      });
      return true;
    });
  }

  /** Restoring a live document changes nothing, and logs nothing. */
  async restore(applicationId: string, id: string): Promise<ApplicationDocument | null> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, applicationId, id, {
        requireOpen: false,
        trashed: true,
      });
      if (!current) return null;
      await requireNotAdmitted(tx, applicationId);
      if (current.deletedAt === null) return toApplicationDocument(current);

      await restore(tx, applicationDocuments, id);
      const row = defined(await lockRow(tx, applicationDocuments, id));
      await this.record(tx, row, {
        event: auditEvent.Restored,
        description: 'Restored application document',
        old: current,
        attributes: row,
      });
      return toApplicationDocument(row);
    });
  }

  /**
   * Removes a soft-deleted document for good (`record-not-deleted` otherwise). Once
   * admitted, when a soft delete is refused, a live one too. Returns its storage key,
   * for the caller to remove after the commit; `null` when missing.
   */
  async forceDelete(applicationId: string, id: string): Promise<string | null> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, applicationId, id, {
        requireOpen: false,
        trashed: true,
      });
      if (!current) return null;

      const application = await lockRow(tx, applications, applicationId);
      if (application?.status === applicationStatus.Admitted) {
        await softDelete(tx, applicationDocuments, id);
      }
      // Nothing references a document, so the message is never used.
      await forceDelete(tx, applicationDocuments, id, 'The document is in use.');
      await this.record(tx, current, {
        event: auditEvent.ForceDeleted,
        description: 'Deleted application document for good',
        old: current,
      });
      return current.path;
    });
  }
}
