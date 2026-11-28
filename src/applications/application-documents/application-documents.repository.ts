import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { eq, getColumns } from "drizzle-orm";
import type { Database, Transaction } from "../../database/database.js";
import {
  applicants,
  applicationDocuments,
  applications,
} from "../../database/schema.js";
import { applicationStatus } from "../../lib/enums/application-status.js";
import type { Guarded, RecordAccess } from "../../lib/record-access.js";
import { requireDraft } from "../require-draft.js";
import { ApplicationDocument } from "./entities/application-document.entity.js";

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
  | "applicationId"
  | "type"
  | "remarks"
  | "originalName"
  | "mimeType"
  | "sizeBytes"
  | "status"
  | "uploadedAt"
> & { path: string }; // The storage key: saved, never returned.

type UpdateApplicationDocumentInput = { id: string } & Partial<
  Pick<ApplicationDocument, "type" | "remarks">
>;

/** `requireOpen` refuses the write unless the application is a draft. */
type WriteOptions = { requireOpen: boolean };

/** The document's application, after checking it's a draft when asked to. */
const findForWrite = (
  tx: Transaction,
  id: string,
  { requireOpen }: WriteOptions,
) => {
  const found = tx
    .select()
    .from(applicationDocuments)
    .where(eq(applicationDocuments.id, id))
    .get();
  if (found && requireOpen) requireDraft(tx, found.applicationId);

  return found;
};

@Injectable()
export class ApplicationDocumentsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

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
    return this.database.transaction(
      (tx) => {
        requireDraft(tx, applicationId);

        return toApplicationDocument(
          tx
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
            .returning()
            .all()[0],
        );
      },
      { behavior: "immediate" },
    );
  }

  /** Only documents of `ownerId`'s applications when given. */
  async findAll(ownerId?: string): Promise<ApplicationDocument[]> {
    const rows = await this.database
      .select(getColumns(applicationDocuments))
      .from(applicationDocuments)
      .innerJoin(
        applications,
        eq(applicationDocuments.applicationId, applications.id),
      )
      .innerJoin(applicants, eq(applications.applicantId, applicants.id))
      .where(ownerId ? eq(applicants.userId, ownerId) : undefined);

    return rows.map((row) => toApplicationDocument(row));
  }

  async findById(id: string): Promise<Guarded<ApplicationDocument> | null> {
    const [row] = await this.database
      .select()
      .from(applicationDocuments)
      .where(eq(applicationDocuments.id, id))
      .limit(1);
    if (!row) return null;

    const access = await this.findApplicationAccess(row.applicationId);

    return access ? { record: toApplicationDocument(row), access } : null;
  }

  async findApplicationAccess(
    applicationId: string,
  ): Promise<RecordAccess | null> {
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
    return this.database.transaction(
      (tx) => {
        if (!findForWrite(tx, id, options)) return null;

        return toApplicationDocument(
          tx
            .update(applicationDocuments)
            .set({ type, remarks })
            .where(eq(applicationDocuments.id, id))
            .returning()
            .all()[0],
        );
      },
      { behavior: "immediate" },
    );
  }

  async delete(id: string, options: WriteOptions): Promise<boolean> {
    return this.database.transaction(
      (tx) => {
        if (!findForWrite(tx, id, options)) return false;

        tx.delete(applicationDocuments)
          .where(eq(applicationDocuments.id, id))
          .run();

        return true;
      },
      { behavior: "immediate" },
    );
  }
}
