import { Inject, Injectable } from "@nestjs/common";
import { type Db, DB } from "../../prisma/prisma.module.js";
import { ApplicationDocument } from "./entities/application-document.entity.js";
import { Models } from "../../prisma/contract.js";

const toApplicationDocument = ({
  id,
  //   applicationId,
  type,
  originalName,
  path,
  mimeType,
  sizeBytes,
  status,
  // verifiedBy,
  verifiedAt,
  remarks,
  // uploadedBy,
  uploadedAt,
}: Models.public_ApplicationDocument): ApplicationDocument => {
  return {
    id,
    // applicationId,
    type,
    originalName,
    path,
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
  | "path"
  | "mimeType"
  | "sizeBytes"
  | "status"
  | "uploadedAt"
>;

type UpdateApplicationDocumentInput = { id: string } & Partial<
  Pick<ApplicationDocument, "type" | "remarks">
>;

@Injectable()
export class ApplicationDocumentsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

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
    const row = await this.db.orm.public.ApplicationDocument.create({
      // applicationId,
      type,
      remarks,
      originalName,
      path,
      mimeType,
      sizeBytes,
      status,
      uploadedAt: new Date(uploadedAt),
    });

    return toApplicationDocument(row);
  }

  async findAll(): Promise<ApplicationDocument[]> {
    const rows = await this.db.orm.public.ApplicationDocument.all();

    return rows.map((row) => toApplicationDocument(row));
  }

  async findById(id: string): Promise<ApplicationDocument | null> {
    const row = await this.db.orm.public.ApplicationDocument.whereUnique({
      id,
    }).first();

    return row ? toApplicationDocument(row) : null;
  }

  async update({
    id,
    type,
    remarks,
  }: UpdateApplicationDocumentInput): Promise<ApplicationDocument | null> {
    const row = await this.db.orm.public.ApplicationDocument.whereUnique({
      id,
    }).update({
      // applicationId,
      type,
      remarks,
    });

    return row ? toApplicationDocument(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const row = await this.db.orm.public.ApplicationDocument.whereUnique({
      id,
    }).delete();

    return row !== null;
  }
}
