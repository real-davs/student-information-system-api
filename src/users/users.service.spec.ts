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
      name: "Ada",
      email: "ada@example.com",
      password: "correct horse battery",
    });

    expect(hasher.hash).toHaveBeenCalledWith("correct horse battery");
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ passwordHash: "hashed" }),
    );
  });

  it("throws NotFoundException for a missing user", async () => {
    repository.findById.mockResolvedValue(null);
    repository.update.mockResolvedValue(null);

    await expect(service.findOne("missing")).rejects.toThrow(NotFoundException);
    await expect(service.update("missing", { name: "x" })).rejects.toThrow(
      NotFoundException,
    );
  });

  it("throws NotFoundException for not deleted user", async () => {
    repository.delete.mockResolvedValue(null);

    await expect(service.remove("not deleted")).rejects.toThrow(
      NotFoundException,
    );
  });
});
