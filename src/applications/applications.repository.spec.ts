import { createTestDatabase } from "../../tests/helpers/test-database.js";
import { ApplicationsRepository } from "./applications.repository.js";

describe("ApplicationsRepository", () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicationsRepository;

  const input = {
    intakeSchoolYear: 2027,
    status: "draft" as const,
    lastCompletedStep: 1,
    consent: true,
  };
  const missingId = "00000000-0000-4000-8000-000000000000";

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicationsRepository(testDatabase.database);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates an application stamped with the current time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));

    const created = await repository.create(input);

    expect(created).toEqual({
      ...input,
      id: expect.any(String),
      submittedAt: "2026-11-27T08:00:00.000Z",
    });
    await expect(repository.findAll()).resolves.toEqual([created]);
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it("saves the under-review status and rejects the old spelling", async () => {
    await expect(
      repository.create({ ...input, status: "under-review" }),
    ).resolves.toMatchObject({ status: "under-review" });

    await expect(
      repository.create({
        ...input,
        intakeSchoolYear: 2028,
        status: "under_review" as "under-review",
      }),
    ).rejects.toMatchObject({
      cause: { message: "CHECK constraint failed: applications_status_check" },
    });
  });

  it("returns null when the application does not exist", async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(
      repository.update({ id: missingId, lastCompletedStep: 2 }),
    ).resolves.toBeNull();
  });

  it("updates only the fields it is given", async () => {
    const created = await repository.create(input);

    await expect(
      repository.update({ id: created.id, lastCompletedStep: 2 }),
    ).resolves.toEqual({ ...created, lastCompletedStep: 2 });
  });

  it("returns the current application when there is nothing to update", async () => {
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
