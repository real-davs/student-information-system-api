import { listQuery } from "../../../tests/helpers/list.js";
import { ConflictException, Logger, NotFoundException } from "@nestjs/common";
import { AuthenticationContext } from "@nestjs/authentication";
import { AuthorizationModule } from "@nestjs/authorization";
import { Test } from "@nestjs/testing";
import { Storage, type StoredUpload } from "@nestjs/storage";
import { ApplicationDocumentPolicy } from "./application-document.policy.js";
import type { User } from "../../users/users.schema.js";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";
import { ApplicationDocumentsService } from "./application-documents.service.js";
import type { ApplicationDocument } from "./entities/application-document.entity.js";

describe("ApplicationDocumentsService", () => {
  const document: ApplicationDocument = {
    id: "00000000-0000-4000-8000-000000000003",
    applicationId: "00000000-0000-4000-8000-000000000002",
    type: "identification",
    originalName: "id.pdf",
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
    findApplicationAccess: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const disk = { delete: vi.fn() };
  const storage = { disk: vi.fn() };

  const input = {
    applicationId: document.applicationId,
    type: "identification" as const,
    remarks: null,
  };
  const file = {
    originalname: "id.pdf",
    key: "a1b2.pdf",
    contentType: "application/pdf",
    size: 2048,
  } as StoredUpload;

  let current: User;
  let service: ApplicationDocumentsService;

  const signedInAs = (id: string, ...roles: User["roles"]) => {
    current = { id, roles } as User;
  };
  const access = (open = true) => ({ ownerId: "owner", open });
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: document,
      access: access(open),
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs("owner", "applicant");
    storage.disk.mockReturnValue(disk);
    repository.findApplicationAccess.mockResolvedValue(access());

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicationDocumentsService,
        ApplicationDocumentPolicy,
        { provide: ApplicationDocumentsRepository, useValue: repository },
        { provide: Storage, useValue: storage },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicationDocumentsService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("stores the uploaded file as a pending document and keeps it", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));
    repository.create.mockResolvedValue(document);

    await expect(service.create(input, file)).resolves.toBe(document);

    expect(repository.create).toHaveBeenCalledWith({
      ...input,
      originalName: "id.pdf",
      path: "a1b2.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      status: "pending",
      uploadedAt: "2026-11-27T08:00:00.000Z",
    });
    expect(disk.delete).not.toHaveBeenCalled();
  });

  it.each([
    ["the application is missing", null, "owner", NotFoundException],
    ["it's someone else's", access(), "other", NotFoundException],
  ])("deletes the upload when %s", async (_case, found, userId, expected) => {
    repository.findApplicationAccess.mockResolvedValue(found);
    signedInAs(userId, "applicant");

    await expect(service.create(input, file)).rejects.toThrow(expected);

    expect(storage.disk).toHaveBeenCalledWith("private");
    expect(disk.delete).toHaveBeenCalledWith("a1b2.pdf");
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("deletes the upload when attaching is forbidden", async () => {
    repository.findApplicationAccess.mockResolvedValue(access(false));

    await expect(service.create(input, file)).rejects.toMatchObject({
      reason: "forbidden",
      ability: "attach",
    });
    expect(disk.delete).toHaveBeenCalledWith("a1b2.pdf");
  });

  it("deletes the upload when the insert fails", async () => {
    repository.create.mockRejectedValue(new ConflictException("submitted"));

    await expect(service.create(input, file)).rejects.toThrow("submitted");
    expect(disk.delete).toHaveBeenCalledWith("a1b2.pdf");
  });

  it("keeps the original error when the cleanup fails too", async () => {
    const logged = vi.spyOn(Logger.prototype, "error").mockReturnValue();
    repository.create.mockRejectedValue(new ConflictException("submitted"));
    disk.delete.mockRejectedValue(new Error("disk offline"));

    await expect(service.create(input, file)).rejects.toThrow("submitted");
    expect(logged).toHaveBeenCalledOnce();
  });

  it("limits an applicant's list to their own", async () => {
    await service.findAll(listQuery());
    signedInAs("staff", "registrar");
    await service.findAll(listQuery());

    expect(
      repository.findAll.mock.calls.map(([, ownerId]): unknown => ownerId),
    ).toEqual(["owner", undefined]);
  });

  it("hides another user's document as not found", async () => {
    stored();
    signedInAs("other", "applicant");

    await expect(service.findOne("d")).rejects.toThrow(NotFoundException);
    await expect(
      service.update("d", { type: "photo", remarks: "x" }),
    ).rejects.toThrow(NotFoundException);
    await expect(service.remove("d")).rejects.toThrow(NotFoundException);
  });

  it("forbids a registrar from changing a document", async () => {
    stored();
    signedInAs("staff", "registrar");

    await expect(service.findOne("d")).resolves.toBe(document);
    await expect(service.remove("d")).rejects.toMatchObject({
      reason: "forbidden",
    });
  });

  it("requires a draft for the owner's writes", async () => {
    stored();
    repository.update.mockResolvedValue(document);
    repository.delete.mockResolvedValue(true);

    await service.update("d", { type: "photo", remarks: "blurry" });
    await service.remove("d");

    expect(repository.update).toHaveBeenCalledWith(
      { id: "d", type: "photo", remarks: "blurry" },
      { requireOpen: true },
    );
    expect(repository.delete).toHaveBeenCalledWith("d", { requireOpen: true });
  });
});
