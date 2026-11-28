import { ConflictException } from "@nestjs/common";
import { createTestDatabase } from "../../tests/helpers/test-database.js";
import { ApplicantsRepository } from "./applicants.repository.js";

describe("ApplicantsRepository", () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicantsRepository;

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
  const missingId = "00000000-0000-4000-8000-000000000000";

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicantsRepository(testDatabase.database);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates and lists applicants as domain objects", async () => {
    const created = await repository.create(input);

    expect(created).toEqual({
      ...input,
      id: expect.any(String),
      email: "maria@example.com",
    });
    await expect(repository.findAll()).resolves.toEqual([created]);
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it("answers a duplicate email with a conflict", async () => {
    await repository.create(input);

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
  });

  it("answers an update to a duplicate email with a conflict", async () => {
    await repository.create(input);
    const { id } = await repository.create({
      ...input,
      email: "ana@example.com",
    });

    await expect(repository.update({ id, email: input.email })).rejects.toThrow(
      ConflictException,
    );
  });

  it("rejects a value outside an enum", async () => {
    await expect(
      repository.create({ ...input, gender: "unknown" as "female" }),
    ).rejects.toMatchObject({
      cause: { message: "CHECK constraint failed: applicants_gender_check" },
    });
  });

  it("returns null when the applicant does not exist", async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(
      repository.update({ id: missingId, firstName: "Ana" }),
    ).resolves.toBeNull();
  });

  it("leaves omitted fields untouched on update", async () => {
    const created = await repository.create(input);

    await expect(
      repository.update({ id: created.id, firstName: "Ana" }),
    ).resolves.toEqual({ ...created, firstName: "Ana" });
  });

  it("normalizes the email when updating", async () => {
    const { id } = await repository.create(input);

    await expect(
      repository.update({ id, email: " Ana@Example.com " }),
    ).resolves.toMatchObject({ email: "ana@example.com" });
  });

  it("returns the current applicant when there is nothing to update", async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id })).resolves.toEqual(
      created,
    );
  });

  it("reports whether a delete removed a row", async () => {
    const { id } = await repository.create(input);

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
  });
});
