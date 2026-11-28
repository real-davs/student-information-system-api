import { ConflictException, NotFoundException } from "@nestjs/common";
import { UserRolesService } from "./user-roles.service.js";
import type { UsersRepository } from "./users.repository.js";

describe("UserRolesService", () => {
  const repository = {
    findById: vi.fn(),
    grantRole: vi.fn(),
    revokeRole: vi.fn(),
  };
  const service = new UserRolesService(
    repository as unknown as UsersRepository,
  );
  const unverified = { id: "u1", emailVerifiedAt: null };

  beforeEach(() => {
    vi.resetAllMocks();
    repository.findById.mockResolvedValue(unverified);
  });

  it.each(["registrar", "admin"] as const)(
    "refuses %s for an unverified email",
    async (staff) => {
      await expect(service.grant("u1", staff)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.grantRole).not.toHaveBeenCalled();
    },
  );

  it("grants staff roles once the email is verified", async () => {
    repository.findById.mockResolvedValue({
      id: "u1",
      emailVerifiedAt: "2026-11-27T08:00:00.000Z",
    });

    await service.grant("u1", "admin");

    expect(repository.grantRole).toHaveBeenCalledWith("u1", "admin");
  });

  it("grants other roles without a verified email", async () => {
    await service.grant("u1", "student");

    expect(repository.grantRole).toHaveBeenCalledWith("u1", "student");
  });

  it("revokes a role", async () => {
    await service.revoke("u1", "student");

    expect(repository.revokeRole).toHaveBeenCalledWith("u1", "student");
  });

  it("answers 404 for a missing user", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.grant("x", "student")).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.revoke("x", "student")).rejects.toThrow(
      NotFoundException,
    );
  });
});
