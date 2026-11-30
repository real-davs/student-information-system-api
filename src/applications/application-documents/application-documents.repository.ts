import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { Guarded, RecordAccess } from '../../lib/record-access.js';
import type { ApplicationDocument } from './entities/application-document.entity.js';
import { type AuditEntry, AuditService } from '../../audit-log/audit.service.js';
import { applicants } from '../../database/schemas/applicants/applicant.js';
import { applicationDocuments } from '../../database/schemas/applications/application-document.js';
import { applications } from '../../database/schemas/applications/application.js';
import { applicationStatus } from '../../lib/enums/application-status.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { lockRow } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { requireDraft } from '../require-draft.js';

const toApplicationDocument = ({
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

type CreateApplicationDocumentInput = Pick<
  ApplicationDocument,
  | 'applicationId'
  | 'type'
  | 'remarks'
  | 'originalName'
  | 'mimeType'
  | 'sizeBytes'
  | 'status'
  | 'uploadedAt'
> & { path: string }; // The storage key: saved, never returned.

type UpdateApplicationDocumentInput = { id: string } & Partial<
  Pick<ApplicationDocument, 'type' | 'remarks'>
>;
import { defined } from '../../lib/utils.js';

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

/**
 * The document, locked, after checking its application is a draft when asked
 * to. The application is locked first, as on submit, then the document.
 */
const findForWrite = async (tx: Transaction, id: string, { requireOpen }: WriteOptions) => {
  const [found] = await tx
    .select({ applicationId: applicationDocuments.applicationId })
    .from(applicationDocuments)
    .where(eq(applicationDocuments.id, id));
  if (!found) return undefined;

  if (requireOpen) await requireDraft(tx, found.applicationId);
  else await lockRow(tx, applications, found.applicationId);

  return lockRow(tx, applicationDocuments, id);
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
    row: typeof applicationDocuments.$inferSelect,
    entry: Pick<AuditEntry, 'event' | 'description' | 'old' | 'attributes'>,
  ) {
    return this.audit.record(tx, {
      ...entry,
      subject: { type: auditSubjectType.ApplicationDocument, id: row.id },
      properties: { applicationId: row.applicationId },
    });
  }

  /** Only on a draft, checked in the same transaction as the insert. */
  async create({
    applicationId,
    type,
    remarks,
    originalName,
    path,
    mimeType,
    sizeBytes,
    status,
    uploadedAt,
  }: CreateApplicationDocumentInput): Promise<ApplicationDocument> {
    return this.database.transaction(async (tx) => {
      await requireDraft(tx, applicationId);

      const rows = await tx
        .insert(applicationDocuments)
        .values({
          applicationId,
          type,
          remarks,
          originalName,
          path,
          mimeType,
          sizeBytes,
          status,
          uploadedAt: new Date(uploadedAt),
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

  /** One page, of only documents of `ownerId`'s applications when given. */
  async findAll(window: ListWindow, ownerId?: string): Promise<Page<ApplicationDocument>> {
    const where = and(ownerId ? eq(applicants.userId, ownerId) : undefined, window.where);
    const toApplication = eq(applicationDocuments.applicationId, applications.id);
    const toApplicant = eq(applications.applicantId, applicants.id);

    const [rows, totals] = await Promise.all([
      this.database
        .select(getColumns(applicationDocuments))
        .from(applicationDocuments)
        .innerJoin(applications, toApplication)
        .innerJoin(applicants, toApplicant)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database
        .select({ total: count() })
        .from(applicationDocuments)
        .innerJoin(applications, toApplication)
        .innerJoin(applicants, toApplicant)
        .where(where),
    ]);

    return toPage(
      rows.map((row) => toApplicationDocument(row)),
      defined(totals[0]).total,
      window,
    );
  }

  /** With `key`, the stored file's: for the service, never for a response. */
  async findById(id: string): Promise<(Guarded<ApplicationDocument> & { key: string }) | null> {
    const [row] = await this.database
      .select()
      .from(applicationDocuments)
      .where(eq(applicationDocuments.id, id))
      .limit(1);
    if (!row) return null;

    const access = await this.findApplicationAccess(row.applicationId);

    return access ? { record: toApplicationDocument(row), access, key: row.path } : null;
  }

  async findApplicationAccess(applicationId: string): Promise<RecordAccess | null> {
    const [row] = await this.database
      .select({ ownerId: applicants.userId, status: applications.status })
      .from(applications)
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .where(eq(applications.id, applicationId))
      .limit(1);

    return row
      ? {
          ownerId: row.ownerId,
          open: row.status === applicationStatus.Draft,
        }
      : null;
  }

  async update(
    { id, type, remarks }: UpdateApplicationDocumentInput,
    options: WriteOptions,
  ): Promise<ApplicationDocument | null> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, id, options);
      if (!current) return null;

      const rows = await tx
        .update(applicationDocuments)
        .set({ type, remarks })
        .where(eq(applicationDocuments.id, id))
        .returning();
      const row = defined(rows[0]);
      await this.record(tx, row, {
        event: auditEvent.Updated,
        description: 'Updated application document',
        old: current,
        attributes: row,
      });

      return toApplicationDocument(row);
    });
  }

  /** The deleted row's storage key, for the caller to remove after the commit; `null` when missing. */
  async delete(id: string, options: WriteOptions): Promise<string | null> {
    return this.database.transaction(async (tx) => {
      const current = await findForWrite(tx, id, options);
      if (!current) return null;

      await tx.delete(applicationDocuments).where(eq(applicationDocuments.id, id));
      await this.record(tx, current, {
        event: auditEvent.Deleted,
        description: 'Deleted application document',
        old: current,
      });

      return current.path;
    });
  }
}
