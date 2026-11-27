import { ConflictException } from "@nestjs/common";
import { PasswordHasher } from "@nestjs/authentication";
import { Test } from "@nestjs/testing";
import { UsersRepository } from "../../users/users.repository.js";
import { CredentialsService } from "./credentials.service.js";

describe("CredentialsService", () => {
  const hasher = { hash: vi.fn(), verify: vi.fn(), needsRehash: vi.fn() };
  const users = {
    findByEmail: vi.fn(),
    create: vi.fn(),
    findCredentials: vi.fn(),
    updatePasswordHash: vi.fn(),
  };

  let service: CredentialsService;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        CredentialsService,
        { provide: PasswordHasher, useValue: hasher },
        { provide: UsersRepository, useValue: users },
      ],
    }).compile();

    service = moduleRef.get(CredentialsService);
  });

  describe("register", () => {
    it("stores the account with a hashed password", async () => {
      users.findByEmail.mockResolvedValue(null);
      hasher.hash.mockResolvedValue("hashed");
      users.create.mockResolvedValue({ id: "u1" });

      await service.register("Ada", "ada@example.com", "correct horse battery");

      expect(users.create).toHaveBeenCalledWith({
        name: "Ada",
        email: "ada@example.com",
        passwordHash: "hashed",
      });
    });

    it("refuses an email that is already registered", async () => {
      users.findByEmail.mockResolvedValue({ id: "u1" });

      await expect(
        service.register("Ada", "ada@example.com", "correct horse battery"),
      ).rejects.toThrow(ConflictException);
      expect(users.create).not.toHaveBeenCalled();
    });
  });

  describe("verify", () => {
    const user = { id: "u1", name: "Ada", email: "ada@example.com" };

    it("returns null for an unknown email", async () => {
      users.findCredentials.mockResolvedValue(null);
      hasher.verify.mockResolvedValue(false);

      await expect(
        service.verify("nobody@example.com", "whatever"),
      ).resolves.toBeNull();
    });

    it("returns null for a wrong password", async () => {
      users.findCredentials.mockResolvedValue({ user, password: "stored" });
      hasher.verify.mockResolvedValue(false);

      await expect(service.verify(user.email, "wrong")).resolves.toBeNull();
      expect(users.updatePasswordHash).not.toHaveBeenCalled();
    });

    it("returns the user for the right password", async () => {
      users.findCredentials.mockResolvedValue({ user, password: "stored" });
      hasher.verify.mockResolvedValue(true);
      hasher.needsRehash.mockReturnValue(false);

      await expect(service.verify(user.email, "right")).resolves.toBe(user);
      expect(users.updatePasswordHash).not.toHaveBeenCalled();
    });

    it("upgrades an outdated hash while it still has the password", async () => {
      users.findCredentials.mockResolvedValue({ user, password: "old-hash" });
      hasher.verify.mockResolvedValue(true);
      hasher.needsRehash.mockReturnValue(true);
      hasher.hash.mockResolvedValue("new-hash");

      await service.verify(user.email, "right");

      expect(users.updatePasswordHash).toHaveBeenCalledWith("u1", "new-hash");
    });
  });
});
