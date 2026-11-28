import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { StoredUpload } from "@nestjs/storage";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";
import { ApplicationDocumentsService } from "./application-documents.service.js";
import type { ApplicationDocument } from "./entities/application-document.entity.js";

describe("ApplicationDocumentsService", () => {
  const document: ApplicationDocument = {
    id: "00000000-0000-4000-8000-000000000003",
    type: "identification",
    originalName: "id.pdf",
    path: "a1b2.pdf",
    mimeType: "application/pdf",
    sizeBytes: 2048,
    status: "pending",
    verifiedAt: null,
    remarks: null,
    uploadedAt: "2026-11-27T08:00:00.000Z",
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  let service: ApplicationDocumentsService;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationDocumentsService,
        { provide: ApplicationDocumentsRepository, useValue: repository },
      ],
    }).compile();

    service = moduleRef.get(ApplicationDocumentsService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores the uploaded file as a pending document", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));
    repository.create.mockResolvedValue(document);

    const file = {
      originalname: "id.pdf",
      key: "a1b2.pdf",
      contentType: "application/pdf",
      size: 2048,
    } as StoredUpload;

    await expect(
      service.create({ type: "identification", remarks: null }, file),
    ).resolves.toBe(document);

    expect(repository.create).toHaveBeenCalledWith({
      type: "identification",
      remarks: null,
      originalName: "id.pdf",
      path: "a1b2.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      status: "pending",
      uploadedAt: "2026-11-27T08:00:00.000Z",
    });
  });

  it("lists every document", async () => {
    repository.findAll.mockResolvedValue([document]);

    await expect(service.findAll()).resolves.toEqual([document]);
  });

  it("returns a document that exists", async () => {
    repository.findById.mockResolvedValue(document);

    await expect(service.findOne(document.id)).resolves.toBe(document);
  });

  it("throws NotFoundException for a missing document", async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
    await expect(
      service.update("missing", { type: "photo", remarks: "x" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("merges the id into the update input", async () => {
    repository.update.mockResolvedValue(document);

    await service.update(document.id, { type: "photo", remarks: "blurry" });

    expect(repository.update).toHaveBeenCalledWith({
      id: document.id,
      type: "photo",
      remarks: "blurry",
    });
  });

  it("removes a document that exists", async () => {
    repository.delete.mockResolvedValue(true);

    await expect(service.remove(document.id)).resolves.toBeUndefined();
  });

  it("throws NotFoundException when there is nothing to delete", async () => {
    repository.delete.mockResolvedValue(false);

    await expect(service.remove("missing")).rejects.toThrow(NotFoundException);
  });
});
