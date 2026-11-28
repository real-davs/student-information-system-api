import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ApplicantsRepository } from "./applicants.repository.js";
import { ApplicantsService } from "./applicants.service.js";
import type { Applicant } from "./entities/applicant.entity.js";

describe("ApplicantsService", () => {
  const applicant: Applicant = {
    id: "00000000-0000-4000-8000-000000000001",
    firstName: "Maria",
    middleName: "Santos",
    lastName: "Dela Cruz",
    suffix: null,
    gender: "female",
    birthDate: "2008-03-14",
    civilStatus: "single",
    email: "maria@example.com",
    contactNumber: "09123456789",
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  let service: ApplicantsService;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicantsService,
        { provide: ApplicantsRepository, useValue: repository },
      ],
    }).compile();

    service = moduleRef.get(ApplicantsService);
  });

  it("creates an applicant through the repository", async () => {
    const { id: _id, ...input } = applicant;
    repository.create.mockResolvedValue(applicant);

    await expect(service.create(input)).resolves.toBe(applicant);
    expect(repository.create).toHaveBeenCalledWith(input);
  });

  it("lists every applicant", async () => {
    repository.findAll.mockResolvedValue([applicant]);

    await expect(service.findAll()).resolves.toEqual([applicant]);
  });

  it("returns an applicant that exists", async () => {
    repository.findById.mockResolvedValue(applicant);

    await expect(service.findOne(applicant.id)).resolves.toBe(applicant);
  });

  it("merges the id into the update input", async () => {
    repository.update.mockResolvedValue(applicant);

    await service.update(applicant.id, { firstName: "Ana" });

    expect(repository.update).toHaveBeenCalledWith({
      id: applicant.id,
      firstName: "Ana",
    });
  });

  it("throws NotFoundException for a missing applicant", async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
    await expect(service.update("missing", { firstName: "x" })).rejects.toThrow(
      NotFoundException,
    );
  });

  it("removes an applicant that exists", async () => {
    repository.delete.mockResolvedValue(true);

    await expect(service.remove(applicant.id)).resolves.toBeUndefined();
  });

  it("throws NotFoundException when there is nothing to delete", async () => {
    repository.delete.mockResolvedValue(false);

    await expect(service.remove("not deleted")).rejects.toThrow(
      NotFoundException,
    );
  });
});
