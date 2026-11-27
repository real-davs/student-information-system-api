import type { Db } from "../../prisma/prisma.module.js";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";

describe("ApplicationDocumentsRepository", () => {
  const first = vi.fn();
  const update = vi.fn();
  const del = vi.fn();
  const ApplicationDocument = {
    create: vi.fn(),
    all: vi.fn(),
    whereUnique: vi.fn(() => ({ first, update, delete: del })),
  };
  const repository = new ApplicationDocumentsRepository({
    orm: { public: { ApplicationDocument } },
  } as unknown as Db);

  const uploadedAt = new Date("2026-11-27T08:00:00.000Z");
  const row = {
    id: "d1",
    type: "identification",
    originalName: "id.pdf",
    path: "a1b2.pdf",
    mimeType: "application/pdf",
    sizeBytes: 2048,
    status: "pending",
    verifiedAt: null,
    remarks: null,
    uploadedAt,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes every file field and converts uploadedAt to a Date", async () => {
    ApplicationDocument.create.mockResolvedValueOnce(row);

    await repository.create({
      type: "identification",
      remarks: null,
      originalName: "id.pdf",
      path: "a1b2.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      status: "pending",
      uploadedAt: "2026-11-27T08:00:00.000Z",
    });

    expect(ApplicationDocument.create).toHaveBeenCalledWith({
      type: "identification",
      remarks: null,
      originalName: "id.pdf",
      path: "a1b2.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      status: "pending",
      uploadedAt,
    });
  });

  it("maps dates to ISO strings and keeps a null verifiedAt", async () => {
    ApplicationDocument.all.mockResolvedValueOnce([row]);

    await expect(repository.findAll()).resolves.toEqual([
      { ...row, uploadedAt: "2026-11-27T08:00:00.000Z", verifiedAt: null },
    ]);
  });

  it("returns null when the document does not exist", async () => {
    first.mockResolvedValueOnce(null);

    await expect(repository.findById("missing")).resolves.toBeNull();
  });

  it("returns null on update when the document does not exist", async () => {
    update.mockResolvedValueOnce(null);

    await expect(
      repository.update({ id: "missing", remarks: "x" }),
    ).resolves.toBeNull();
  });

  it("reports whether a delete removed a row", async () => {
    del.mockResolvedValueOnce(row);
    await expect(repository.delete("d1")).resolves.toBe(true);

    del.mockResolvedValueOnce(null);
    await expect(repository.delete("missing")).resolves.toBe(false);
  });
});
