import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ApplicationsRepository } from "./applications.repository.js";
import { ApplicationsService } from "./applications.service.js";
import type { Application } from "./entities/application.entity.js";

describe("ApplicationsService", () => {
  const application: Application = {
    id: "00000000-0000-4000-8000-000000000002",
    intakeSchoolYear: 2027,
    status: "draft",
    lastCompletedStep: 1,
    consent: true,
    submittedAt: "2026-11-27T08:00:00.000Z",
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  let service: ApplicationsService;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        { provide: ApplicationsRepository, useValue: repository },
      ],
    }).compile();

    service = moduleRef.get(ApplicationsService);
  });

  it("creates an application through the repository", async () => {
    const input = {
      intakeSchoolYear: 2027,
      status: "draft" as const,
      lastCompletedStep: 1,
      consent: true,
    };
    repository.create.mockResolvedValue(application);

    await expect(service.create(input)).resolves.toBe(application);
    expect(repository.create).toHaveBeenCalledWith(input);
  });

  it("lists every application", async () => {
    repository.findAll.mockResolvedValue([application]);

    await expect(service.findAll()).resolves.toEqual([application]);
  });

  it("returns an application that exists", async () => {
    repository.findById.mockResolvedValue(application);

    await expect(service.findOne(application.id)).resolves.toBe(application);
  });

  it("throws NotFoundException for a missing application", async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
    await expect(
      service.update("missing", { lastCompletedStep: 2 }),
    ).rejects.toThrow(NotFoundException);
  });

  it("merges the id into the update input", async () => {
    repository.update.mockResolvedValue(application);

    await service.update(application.id, { lastCompletedStep: 2 });

    expect(repository.update).toHaveBeenCalledWith({
      id: application.id,
      lastCompletedStep: 2,
    });
  });

  it("removes an application that exists", async () => {
    repository.delete.mockResolvedValue(true);

    await expect(service.remove(application.id)).resolves.toBeUndefined();
  });

  it("throws NotFoundException when there is nothing to delete", async () => {
    repository.delete.mockResolvedValue(false);

    await expect(service.remove("missing")).rejects.toThrow(NotFoundException);
  });
});
