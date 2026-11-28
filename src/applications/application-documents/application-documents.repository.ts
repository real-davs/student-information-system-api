import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { eq } from "drizzle-orm";
import type { Database } from "../../database/database.js";
import { applicationDocuments } from "../../database/schema.js";
import { ApplicationDocument } from "./entities/application-document.entity.js";

const toApplicationDocument = ({
  id,
  //   applicationId,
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
    // applicationId,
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

// Add "applicationId" later
type CreateApplicationDocumentInput = Pick<
  ApplicationDocument,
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

@Injectable()
export class ApplicationDocumentsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  // Add "applicationId" later
  async create({
    type,
    remarks,
    originalName,
    path,
    mimeType,
    sizeBytes,
    status,
    uploadedAt,
  }: CreateApplicationDocumentInput): Promise<ApplicationDocument> {
    const [row] = await this.database
      .insert(applicationDocuments)
      .values({
        // applicationId,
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

    return toApplicationDocument(row);
  }

  async findAll(): Promise<ApplicationDocument[]> {
    const rows = await this.database.select().from(applicationDocuments);

    return rows.map((row) => toApplicationDocument(row));
  }

  async findById(id: string): Promise<ApplicationDocument | null> {
    const [row] = await this.database
      .select()
      .from(applicationDocuments)
      .where(eq(applicationDocuments.id, id))
      .limit(1);

    return row ? toApplicationDocument(row) : null;
  }

  async update({
    id,
    type,
    remarks,
  }: UpdateApplicationDocumentInput): Promise<ApplicationDocument | null> {
    const [row] = await this.database
      .update(applicationDocuments)
      .set({
        // applicationId,
        type,
        remarks,
      })
      .where(eq(applicationDocuments.id, id))
      .returning();

    return row ? toApplicationDocument(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.database
      .delete(applicationDocuments)
      .where(eq(applicationDocuments.id, id))
      .returning({ id: applicationDocuments.id });

    return rows.length > 0;
  }
}
