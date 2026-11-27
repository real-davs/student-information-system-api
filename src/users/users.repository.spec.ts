import { ConflictException } from "@nestjs/common";
import type { Db } from "../prisma/prisma.module.js";
import { UsersRepository } from "./users.repository.js";

describe("UsersRepository", () => {
  const update = vi.fn();
  const first = vi.fn();
  const User = {
    create: vi.fn(),
    where: vi.fn(() => ({ update })),
    whereUnique: vi.fn(() => ({ update, first })),
  };
  const repository = new UsersRepository({
    orm: { public: { User } },
  } as unknown as Db);

  const duplicate = Object.assign(new Error("duplicate key"), {
    sqlState: "23505",
  });
  const input = {
    name: "Ada",
    email: "ada@example.com",
    passwordHash: "hashed",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes a new password hash to the database", async () => {
    await repository.updatePasswordHash("u1", "new-hash");

    expect(User.whereUnique).toHaveBeenCalledWith({ id: "u1" });
    expect(update).toHaveBeenCalledWith({ password: "new-hash" });
  });

  it("verifies only while the user still has that address", async () => {
    update.mockResolvedValueOnce({ id: "u1" });

    await expect(
      repository.markEmailVerified("u1", " Ada@Example.com "),
    ).resolves.toBe(true);
    expect(User.where).toHaveBeenCalledWith({
      id: "u1",
      email: "ada@example.com",
    });
    expect(update).toHaveBeenCalledWith({ emailVerifiedAt: expect.any(Date) });

    update.mockResolvedValueOnce(null);
    await expect(
      repository.markEmailVerified("u1", "old@example.com"),
    ).resolves.toBe(false);
  });

  it("answers a duplicate email with a conflict", async () => {
    first.mockResolvedValueOnce({
      id: "u1",
      name: "Ada",
      email: "old@example.com",
      emailVerifiedAt: null,
    });
    User.create.mockRejectedValueOnce(duplicate);
    update.mockRejectedValueOnce(duplicate);

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
    await expect(
      repository.update({ id: "u1", email: input.email }),
    ).rejects.toThrow(ConflictException);
  });

  it("passes other database errors through", async () => {
    const failure = new Error("connection lost");
    User.create.mockRejectedValueOnce(failure);

    await expect(repository.create(input)).rejects.toBe(failure);
  });

  it("removes verification only when the email changes", async () => {
    const row = {
      id: "u1",
      name: "Ada",
      email: "ada@example.com",
      emailVerifiedAt: new Date(),
    };
    first.mockResolvedValue(row);
    update.mockResolvedValue(row);

    await repository.update({ id: "u1", email: "new@example.com" });
    expect(update).toHaveBeenLastCalledWith({
      email: "new@example.com",
      emailVerifiedAt: null,
    });

    await repository.update({ id: "u1", email: " Ada@Example.com " });
    expect(update).toHaveBeenLastCalledWith({ email: "ada@example.com" });
  });
});
