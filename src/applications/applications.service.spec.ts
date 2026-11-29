import { listQuery } from "../../tests/helpers/list.js";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { AuthenticationContext } from "@nestjs/authentication";
import { AuthorizationModule } from "@nestjs/authorization";
import { Test } from "@nestjs/testing";
import { ApplicationsRepository } from "./applications.repository.js";
import { ApplicationsService } from "./applications.service.js";
import { ApplicationPolicy } from "./application.policy.js";
import type { Application } from "./entities/application.entity.js";
import type { User } from "../users/users.schema.js";

describe("ApplicationsService", () => {
  const application: Application = {
    id: "00000000-0000-4000-8000-000000000002",
    applicantId: "00000000-0000-4000-8000-000000000001",
    intakeSchoolYear: 2027,
    status: "draft",
    lastCompletedStep: 1,
    consent: true,
    submittedAt: null,
  };
  const input = {
    intakeSchoolYear: 2027,
    lastCompletedStep: 1,
    consent: true,
  };

  const repository = {
    create: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    findApplicantId: vi.fn(),
    update: vi.fn(),
    submit: vi.fn(),
    changeStatus: vi.fn(),
    delete: vi.fn(),
  };

  let current: User;
  let service: ApplicationsService;

  const signedInAs = (id: string, ...roles: User["roles"]) => {
    current = { id, roles } as User;
  };
  /** The record as the repository finds it, owned by `owner`. */
  const stored = (open = true) =>
    repository.findById.mockResolvedValue({
      record: application,
      access: { ownerId: "owner", open },
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    signedInAs("owner", "applicant");

    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [
        ApplicationsService,
        ApplicationPolicy,
        { provide: ApplicationsRepository, useValue: repository },
        {
          provide: AuthenticationContext,
          useValue: { requireUser: () => current },
        },
      ],
    }).compile();
    await moduleRef.init();

    service = moduleRef.get(ApplicationsService);
  });

  it("creates under the caller's own profile", async () => {
    repository.findApplicantId.mockResolvedValue(application.applicantId);

    await service.create(input);

    expect(repository.findApplicantId).toHaveBeenCalledWith("owner");
    expect(repository.create).toHaveBeenCalledWith({
      ...input,
      applicantId: application.applicantId,
    });
  });

  it("asks for a profile before the first application", async () => {
    repository.findApplicantId.mockResolvedValue(null);

    await expect(service.create(input)).rejects.toThrow(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("limits an applicant's list to their own, but not a registrar's", async () => {
    await service.findAll(listQuery());
    signedInAs("staff", "registrar");
    await service.findAll(listQuery());

    expect(
      repository.findAll.mock.calls.map(([, ownerId]): unknown => ownerId),
    ).toEqual(["owner", undefined]);
  });

  it("hides another applicant's application as not found", async () => {
    stored();
    signedInAs("other", "applicant");

    for (const attempt of [
      () => service.findOne("a"),
      () => service.update("a", {}),
      () => service.submit("a"),
      () => service.changeStatus("a", { status: "admitted" }),
      () => service.remove("a"),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundException);
    }
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it("forbids the owner from changing a submitted application", async () => {
    stored(false);

    await expect(service.update("a", {})).rejects.toMatchObject({
      reason: "forbidden",
      ability: "update",
    });
    await expect(service.remove("a")).rejects.toMatchObject({
      reason: "forbidden",
      ability: "delete",
    });
  });

  it("makes only the owner's writes depend on the draft", async () => {
    stored();
    repository.update.mockResolvedValue(application);
    repository.delete.mockResolvedValue(true);

    await service.update("a", { lastCompletedStep: 2 });
    signedInAs("boss", "admin");
    await service.remove("a");

    expect(repository.update).toHaveBeenCalledWith(
      { id: "a", lastCompletedStep: 2 },
      { requireOpen: true },
    );
    expect(repository.delete).toHaveBeenCalledWith("a", { requireOpen: false });
  });

  it("lets only the owner submit", async () => {
    stored();
    repository.submit.mockResolvedValue(application);

    await expect(service.submit("a")).resolves.toBe(application);

    signedInAs("boss", "admin", "applicant");
    await expect(service.submit("a")).rejects.toMatchObject({
      reason: "forbidden",
      ability: "submit",
    });
  });

  it.each(["registrar", "admin"] as const)(
    "lets a %s review others, but not themselves",
    async (staff) => {
      stored(false);
      repository.changeStatus.mockResolvedValue(application);

      signedInAs("owner", "applicant", staff);
      await expect(
        service.changeStatus("a", { status: "admitted" }),
      ).rejects.toMatchObject({ reason: "forbidden" });
      expect(repository.changeStatus).not.toHaveBeenCalled();

      signedInAs("someone-else", staff);
      await service.changeStatus("a", { status: "admitted" });
      expect(repository.changeStatus).toHaveBeenCalledWith("a", "admitted");
    },
  );

  it("answers 404 when there is no such application", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
  });
});
