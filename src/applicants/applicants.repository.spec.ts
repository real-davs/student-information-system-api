import { ConflictException } from "@nestjs/common";
import type { Db } from "../prisma/prisma.module.js";
import { ApplicantsRepository } from "./applicants.repository.js";

describe("ApplicantsRepository", () => {
  const first = vi.fn();
  const update = vi.fn();
  const del = vi.fn();
  const Applicant = {
    create: vi.fn(),
    all: vi.fn(),
    whereUnique: vi.fn(() => ({ first, update, delete: del })),
  };
  const repository = new ApplicantsRepository({
    orm: { public: { Applicant } },
  } as unknown as Db);

  const row = {
    id: "a1",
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

  const input = {
    firstName: "Maria",
    middleName: "Santos",
    lastName: "Dela Cruz",
    suffix: null,
    gender: "female" as const,
    birthDate: "2008-03-14",
    civilStatus: "single" as const,
    email: " Maria@Example.com ",
    contactNumber: "09123456789",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists applicants as domain objects", async () => {
    Applicant.all.mockResolvedValueOnce([row]);

    await expect(repository.findAll()).resolves.toEqual([row]);
  });

  it("normalizes the email when creating", async () => {
    Applicant.create.mockResolvedValueOnce(row);

    await repository.create(input);

    expect(Applicant.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: "maria@example.com" }),
    );
  });

  it("answers a duplicate email with a conflict", async () => {
    Applicant.create.mockRejectedValueOnce(
      Object.assign(new Error("duplicate"), { sqlState: "23505" }),
    );

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
  });

  it("returns null when the applicant does not exist", async () => {
    first.mockResolvedValueOnce(null);

    await expect(repository.findById("missing")).resolves.toBeNull();
  });

  it("returns null on update when the applicant does not exist", async () => {
    first.mockResolvedValueOnce(null);

    await expect(
      repository.update({ id: "missing", firstName: "Ana" }),
    ).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("leaves omitted optional fields untouched on update", async () => {
    first.mockResolvedValueOnce(row);
    update.mockResolvedValueOnce(row);

    await repository.update({ id: "a1", firstName: "Ana" });

    const data = update.mock.calls[0][0];
    expect(data.firstName).toBe("Ana");
    expect(data.middleName).toBeUndefined();
    expect(data.suffix).toBeUndefined();
  });

  it("normalizes the email when updating", async () => {
    first.mockResolvedValueOnce(row);
    update.mockResolvedValueOnce(row);

    await repository.update({ id: "a1", email: " Ana@Example.com " });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ana@example.com" }),
    );
  });

  it("reports whether a delete removed a row", async () => {
    del.mockResolvedValueOnce(row);
    await expect(repository.delete("a1")).resolves.toBe(true);

    del.mockResolvedValueOnce(null);
    await expect(repository.delete("missing")).resolves.toBe(false);
  });
});
