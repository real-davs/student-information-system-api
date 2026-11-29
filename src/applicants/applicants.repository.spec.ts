import { auditEntries, auditing } from "../../tests/helpers/audit.js";
import {
  ConflictException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { createTestDatabase } from "../../tests/helpers/test-database.js";
import { caller, everything, rows } from "../../tests/helpers/list.js";
import { userRoles } from "../database/schema.js";
import { applicantsList } from "./applicants.list.js";
import { seedApplication, seedUser } from "../../tests/helpers/seed.js";
import { ApplicantsRepository } from "./applicants.repository.js";
import { UsersRepository } from "../users/users.repository.js";
import { RuleViolation } from "../lib/rule-violation.js";

describe("ApplicantsRepository", () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicantsRepository;

  const fields = {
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
  const open = { requireOpen: true };
  const any = { requireOpen: false };
  let input: typeof fields & { userId: string };

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicantsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    input = { ...fields, userId: await seedUser(testDatabase.database) };
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates and lists applicants as domain objects", async () => {
    const created = await repository.create(input);

    expect(created).toEqual({
      ...input,
      id: expect.any(String) as unknown,
      email: "maria@example.com",
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([
      created,
    ]);
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: created,
      access: { ownerId: input.userId, open: true },
    });
  });

  it("filters by email and includes the account with its roles", async () => {
    const mine = await repository.create(input);
    await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: "other@example.com",
    });
    await testDatabase.database
      .insert(userRoles)
      .values({ userId: input.userId, role: "applicant" });
    const query = applicantsList.schema.parse({
      "filter[email]": " MARIA@example.com",
      include: "user",
    });

    const page = await repository.findAll(
      applicantsList.window(query, caller("admin")),
    );

    expect(page.meta.total).toBe(1);
    expect(page.data).toEqual([
      {
        ...mine,
        user: expect.objectContaining({
          id: input.userId,
          roles: ["applicant"],
        }) as unknown,
      },
    ]);
    expect(() => applicantsList.window(query, caller("registrar"))).toThrow(
      UnprocessableEntityException,
    );
  });

  it("answers a duplicate email with a conflict", async () => {
    await repository.create(input);
    const other = {
      ...input,
      userId: await seedUser(testDatabase.database),
    };

    await expect(repository.create(other)).rejects.toThrow(
      "Email is already registered.",
    );
  });

  it("allows one profile per user, and says that's the clash", async () => {
    await repository.create(input);

    await expect(
      repository.create({ ...input, email: "second@example.com" }),
    ).rejects.toThrow("You already have an applicant profile.");
  });

  it("answers an update to a duplicate email with a conflict", async () => {
    await repository.create(input);
    const { id } = await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: "ana@example.com",
    });

    await expect(
      repository.update({ id, email: input.email }, any),
    ).rejects.toThrow(ConflictException);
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
      repository.update({ id: missingId, firstName: "Ana" }, any),
    ).resolves.toBeNull();
  });

  it("leaves omitted fields untouched on update", async () => {
    const created = await repository.create(input);

    await expect(
      repository.update({ id: created.id, firstName: "Ana" }, any),
    ).resolves.toEqual({ ...created, firstName: "Ana" });
  });

  it("normalizes the email when updating", async () => {
    const { id } = await repository.create(input);

    await expect(
      repository.update({ id, email: " Ana@Example.com " }, any),
    ).resolves.toMatchObject({ email: "ana@example.com" });
  });

  it("returns the current applicant when there is nothing to update", async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id }, any)).resolves.toEqual(
      created,
    );
  });

  it("reports whether a delete removed a row", async () => {
    const { id } = await repository.create(input);

    await expect(repository.delete(id, any)).resolves.toBe(true);
    await expect(repository.delete(id, any)).resolves.toBe(false);
  });

  it("lists only one owner's profile when asked to", async () => {
    const mine = await repository.create(input);
    await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: "ana@example.com",
    });

    await expect(rows(repository.findAll(everything()))).resolves.toHaveLength(
      2,
    );
    await expect(
      rows(repository.findAll(everything(), input.userId)),
    ).resolves.toEqual([mine]);
  });

  it("locks the profile once an application leaves draft", async () => {
    const { id } = await repository.create(input);
    await seedApplication(testDatabase.database, id);
    await expect(
      repository.update({ id, firstName: "Ana" }, open),
    ).resolves.toMatchObject({ firstName: "Ana" });

    await seedApplication(testDatabase.database, id, {
      status: "submitted",
      intakeSchoolYear: 2028,
    });

    await expect(repository.findById(id)).resolves.toMatchObject({
      access: { open: false },
    });
    await expect(
      repository.update({ id, firstName: "Eva" }, open),
    ).rejects.toThrow("The profile is locked");
    await expect(repository.delete(id, open)).rejects.toThrow(
      "The profile is locked",
    );
    await expect(
      repository.update({ id, firstName: "Eva" }, any),
    ).resolves.toMatchObject({ firstName: "Eva" });
  });

  it("keeps a profile that has applications, and its user", async () => {
    const { id } = await repository.create(input);
    await seedApplication(testDatabase.database, id);
    const accounts = new UsersRepository(testDatabase.database, audit);

    await expect(repository.delete(id, any)).rejects.toThrow(
      "Delete the applicant's applications first.",
    );
    await expect(accounts.delete(input.userId)).rejects.toThrow(
      "Delete the user's applicant profile first.",
    );
    await expect(repository.findById(id)).resolves.not.toBeNull();
  });

  describe("audit log", () => {
    const entries = () => auditEntries(testDatabase.database);

    it("logs create, update and delete with the causer", async () => {
      const created = await asUser(input.userId, () =>
        repository.create(input),
      );
      await asUser(input.userId, () =>
        repository.update({ id: created.id, firstName: "Ana" }, open),
      );
      await repository.update({ id: created.id, firstName: "Ana" }, open);
      await repository.delete(created.id, open);

      expect(entries()).toEqual([
        expect.objectContaining({
          event: "created",
          subjectType: "applicant",
          subjectId: created.id,
          causerId: input.userId,
          changes: {
            attributes: expect.objectContaining({
              firstName: "Maria",
            }) as unknown,
          },
        }),
        expect.objectContaining({
          event: "updated",
          causerId: input.userId,
          changes: {
            old: { firstName: "Maria" },
            attributes: { firstName: "Ana" },
          },
        }),
        expect.objectContaining({
          event: "deleted",
          causerId: null,
          changes: {
            old: expect.objectContaining({ firstName: "Ana" }) as unknown,
          },
        }),
      ]);
    });

    it("logs nothing when the write is refused", async () => {
      const created = await repository.create(input);
      await seedApplication(testDatabase.database, created.id, {
        status: "submitted",
      });

      await expect(
        repository.update({ id: created.id, firstName: "Ana" }, open),
      ).rejects.toThrow(RuleViolation);
      await expect(repository.delete(created.id, any)).rejects.toThrow(
        ConflictException,
      );

      expect(entries().map((entry) => entry.event)).toEqual(["created"]);
    });
  });
});
