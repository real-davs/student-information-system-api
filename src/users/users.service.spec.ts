import { NotFoundException } from "@nestjs/common";
import { PasswordHasher } from "@nestjs/authentication";
import { Test } from "@nestjs/testing";
import { UsersRepository } from "./users.repository.js";
import { UsersService } from "./users.service.js";

describe("UsersService", () => {
  const repository = {
    create: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  const hasher = { hash: vi.fn() };
  let service: UsersService;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: UsersRepository, useValue: repository },
        { provide: PasswordHasher, useValue: hasher },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  it("stores a hash of the password when creating a user", async () => {
    hasher.hash.mockResolvedValue("hashed");

    await service.create({
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      password: "correct horse battery",
    });

    expect(hasher.hash).toHaveBeenCalledWith("correct horse battery");
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ passwordHash: "hashed" }),
    );
  });

  it("stores the full name built from the parts", async () => {
    hasher.hash.mockResolvedValue("hashed");

    await service.create({
      firstName: "Jose",
      middleName: "Protacio",
      lastName: "Rizal",
      suffix: "Jr.",
      email: "jose@example.com",
      password: "correct horse battery",
    });

    expect(repository.create).toHaveBeenCalledWith({
      name: "Jose Protacio Rizal Jr.",
      email: "jose@example.com",
      passwordHash: "hashed",
    });
  });

  it("rebuilds the name when an update sends the parts", async () => {
    repository.update.mockResolvedValue({ id: "u1" });

    await service.update("u1", { firstName: "Jose", lastName: "Rizal" });

    expect(repository.update).toHaveBeenCalledWith({
      id: "u1",
      email: undefined,
      name: "Jose Rizal",
    });
  });

  it("leaves the name alone on an email-only update", async () => {
    repository.update.mockResolvedValue({ id: "u1" });

    await service.update("u1", { email: "new@example.com" });

    expect(repository.update).toHaveBeenCalledWith({
      id: "u1",
      email: "new@example.com",
      name: undefined,
    });
  });

  it("throws NotFoundException for a missing user", async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
    await expect(
      service.update("missing", { firstName: "x", lastName: "y" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("throws NotFoundException for not deleted user", async () => {
    repository.delete.mockResolvedValue(null);

    await expect(service.remove("not deleted")).rejects.toThrow(
      NotFoundException,
    );
  });
});
