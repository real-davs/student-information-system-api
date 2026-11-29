import { listQuery } from "../../tests/helpers/list.js";
import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AuthenticationContext } from "@nestjs/authentication";
import { AuthorizationModule } from "@nestjs/authorization";
import { ApplicantPolicy } from "./applicant.policy.js";
import type { User } from "../users/users.schema.js";
import { ApplicantsRepository } from "./applicants.repository.js";
import { ApplicantsService } from "./applicants.service.js";
import type { Applicant } from "./entities/applicant.entity.js";

describe("ApplicantsService", () => {
  const applicant: Applicant = {
    id: "00000000-0000-4000-8000-000000000001",
    userId: "owner",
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

  let current: User;
  let service: ApplicantsService;

  const signedInAs = (id: string, ...roles: User["roles"]) => {
    current = { id, roles } as User;
  };
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: applicant,
      access: { ownerId: "owner", open },
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs("owner", "applicant");

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicantsService,
        ApplicantPolicy,
        { provide: ApplicantsRepository, useValue: repository },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicantsService);
  });

  it("makes the caller the owner of a new profile", async () => {
    const { id: _id, userId: _userId, ...input } = applicant;
    repository.create.mockResolvedValue(applicant);

    await expect(service.create(input)).resolves.toBe(applicant);
    expect(repository.create).toHaveBeenCalledWith({
      ...input,
      userId: "owner",
    });
  });

  it("lists the applicant's own, or everyone's for staff", async () => {
    await service.findAll(listQuery());
    signedInAs("boss", "admin");
    await service.findAll(listQuery());

    expect(
      repository.findAll.mock.calls.map(([, ownerId]): unknown => ownerId),
    ).toEqual(["owner", undefined]);
  });

  it("returns a visible applicant", async () => {
    stored();

    await expect(service.findOne(applicant.id)).resolves.toBe(applicant);
  });

  it("hides another user's profile as not found", async () => {
    stored();
    signedInAs("other", "applicant");

    await expect(service.findOne("a")).rejects.toThrow(NotFoundException);
    await expect(service.update("a", {})).rejects.toThrow(NotFoundException);
    await expect(service.remove("a")).rejects.toThrow(NotFoundException);
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it("forbids writes a registrar or a locked owner can't make", async () => {
    stored(false);

    for (const roles of [["applicant"], ["registrar"]] as User["roles"][]) {
      signedInAs(roles[0] === "applicant" ? "owner" : "staff", ...roles);

      await expect(service.update("a", {})).rejects.toMatchObject({
        reason: "forbidden",
      });
      await expect(service.remove("a")).rejects.toMatchObject({
        reason: "forbidden",
      });
    }
  });

  it("requires an unlocked profile of everyone but admins", async () => {
    stored();
    repository.update.mockResolvedValue(applicant);
    repository.delete.mockResolvedValue(true);

    await service.update(applicant.id, { firstName: "Ana" });
    signedInAs("boss", "admin");
    await service.remove(applicant.id);

    expect(repository.update).toHaveBeenCalledWith(
      { id: applicant.id, firstName: "Ana" },
      { requireOpen: true },
    );
    expect(repository.delete).toHaveBeenCalledWith(applicant.id, {
      requireOpen: false,
    });
  });

  it("throws NotFoundException for a missing applicant", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
  });
});
