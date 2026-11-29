import { auditEntries, auditing } from "../../tests/helpers/audit.js";
import { seedUser } from "../../tests/helpers/seed.js";
import { ConflictException } from "@nestjs/common";
import { createTestDatabase } from "../../tests/helpers/test-database.js";
import { caller, everything, rows } from "../../tests/helpers/list.js";
import { usersList } from "./users.list.js";
import { userRoles, users } from "../database/schema.js";
import { UsersRepository } from "./users.repository.js";
import { RuleViolation } from "../lib/rule-violation.js";

describe("UsersRepository", () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: UsersRepository;

  const input = {
    name: "Ada",
    email: "ada@example.com",
    passwordHash: "hashed",
  };
  const missingId = "00000000-0000-4000-8000-000000000000";

  const storedRows = () => testDatabase.database.select().from(users);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new UsersRepository(testDatabase.database, audit);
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

  it("creates a user with a normalized email and no password in the result", async () => {
    const created = await repository.create({
      ...input,
      email: " Ada@Example.com ",
    });

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      name: "Ada",
      email: "ada@example.com",
      emailVerifiedAt: null,
      roles: ["applicant"],
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([
      created,
    ]);
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    await expect(repository.findByEmail("ADA@example.com")).resolves.toEqual(
      created,
    );
  });

  it("returns null for a user that does not exist", async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(
      repository.findByEmail("nobody@example.com"),
    ).resolves.toBeNull();
    await expect(
      repository.findCredentials("nobody@example.com"),
    ).resolves.toBeNull();
    await expect(
      repository.update({ id: missingId, name: "Grace" }),
    ).resolves.toBeNull();
  });

  it("writes a new password hash to the database", async () => {
    const { id } = await repository.create(input);

    await repository.updatePasswordHash(id, "new-hash");

    await expect(
      repository.findCredentials(input.email),
    ).resolves.toMatchObject({ user: { id }, password: "new-hash" });
  });

  it("verifies only while the user still has that address", async () => {
    const { id } = await repository.create(input);

    await expect(
      repository.markEmailVerified(id, "old@example.com"),
    ).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toMatchObject({
      emailVerifiedAt: null,
    });

    await expect(
      repository.markEmailVerified(id, " Ada@Example.com "),
    ).resolves.toBe(true);
    await expect(repository.findById(id)).resolves.toMatchObject({
      emailVerifiedAt: expect.any(String) as unknown,
    });
  });

  it("answers a duplicate email with a conflict", async () => {
    await repository.create(input);
    const other = await repository.create({
      ...input,
      email: "grace@example.com",
    });

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
    await expect(
      repository.update({ id: other.id, email: input.email }),
    ).rejects.toThrow(ConflictException);
  });

  it("removes verification only when the email changes", async () => {
    const { id } = await repository.create({
      ...input,
      emailVerifiedAt: new Date(),
    });

    await expect(
      repository.update({ id, email: " Ada@Example.com " }),
    ).resolves.toMatchObject({
      emailVerifiedAt: expect.any(String) as unknown,
    });

    await expect(
      repository.update({ id, email: "new@example.com" }),
    ).resolves.toMatchObject({
      email: "new@example.com",
      emailVerifiedAt: null,
    });
  });

  it("returns the current user when there is nothing to update", async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id })).resolves.toEqual(
      created,
    );
  });

  it("advances updatedAt on update", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));
    const { id } = await repository.create(input);

    vi.setSystemTime(new Date("2026-11-27T09:00:00.000Z"));
    await repository.update({ id, name: "Grace" });

    const [row] = await storedRows();
    expect(row?.updatedAt).toEqual(new Date("2026-11-27T09:00:00.000Z"));
  });

  it("reports whether a delete removed a row", async () => {
    const { id } = await repository.create(input);

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
  });

  it("stores no user or role when sign-up fails", async () => {
    await repository.create(input);

    await expect(repository.create(input)).rejects.toThrow(ConflictException);

    await expect(storedRows()).resolves.toHaveLength(1);
    await expect(
      testDatabase.database.select().from(userRoles),
    ).resolves.toHaveLength(1);
  });

  it("rolls the user back when the role can't be saved", async () => {
    const client = testDatabase.database.$client;
    client.exec(
      "create trigger no_roles before insert on user_roles begin select raise(abort, 'no roles'); end",
    );

    // Drizzle puts the driver's error in `cause`.
    await expect(repository.create(input)).rejects.toMatchObject({
      cause: { message: "no roles" },
    });
    client.exec("drop trigger no_roles");

    await expect(storedRows()).resolves.toEqual([]);
  });

  it("grants and revokes roles, listing each user's own", async () => {
    const ada = await repository.create(input);
    const grace = await repository.create({
      ...input,
      email: "grace@example.com",
    });

    await repository.grantRole(ada.id, "teacher");
    await repository.grantRole(ada.id, "teacher");
    await repository.revokeRole(grace.id, "applicant");

    await expect(repository.findById(ada.id)).resolves.toMatchObject({
      roles: ["applicant", "teacher"],
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: ada.id,
          roles: ["applicant", "teacher"],
        }),
        expect.objectContaining({ id: grace.id, roles: [] }),
      ]),
    );
  });

  it("pages by name and filters by a role held", async () => {
    for (const name of ["Cleo", "Ada", "Bea"]) {
      const { id } = await repository.create({
        ...input,
        name,
        email: `${name}@example.com`,
      });
      if (name !== "Bea") await repository.grantRole(id, "teacher");
    }
    const window = (raw: Record<string, string>) =>
      usersList.window(usersList.schema.parse(raw), caller("admin"));

    const first = await repository.findAll(window({ perPage: "2" }));
    expect(first.data.map((user) => user.name)).toEqual(["Ada", "Bea"]);
    expect(first.meta).toEqual({ page: 1, perPage: 2, total: 3, lastPage: 2 });

    const teachers = await repository.findAll(
      window({ "filter[role]": "teacher", sort: "-name" }),
    );
    expect(teachers.data.map((user) => user.name)).toEqual(["Cleo", "Ada"]);
    expect(teachers.data[0]?.roles).toEqual(["applicant", "teacher"]);
  });

  it("filters by part of the name, in any case", async () => {
    for (const name of [
      "Jose Protacio Rizal Jr.",
      "Ada Lovelace",
      "100% Rizal",
    ]) {
      await repository.create({
        ...input,
        name,
        email: `${name.length}@example.com`,
      });
    }
    const filter = (value: string) =>
      repository.findAll(
        usersList.window(
          usersList.schema.parse({ "filter[name]": value }),
          caller("admin"),
        ),
      );

    const rizals = await filter("rIZAL");
    expect(rizals.data.map((user) => user.name)).toEqual([
      "100% Rizal",
      "Jose Protacio Rizal Jr.",
    ]);

    // A LIKE wildcard is matched as itself.
    const percent = await filter("%");
    expect(percent.data.map((user) => user.name)).toEqual(["100% Rizal"]);
  });

  it("keeps the last admin", async () => {
    const { id } = await repository.create(input);
    await repository.grantRole(id, "admin");

    await expect(repository.revokeRole(id, "admin")).rejects.toThrow(
      ConflictException,
    );
    await expect(repository.revokeRole(id, "admin")).rejects.toMatchObject({
      rule: "last-admin",
    });
    await expect(repository.delete(id)).rejects.toThrow(ConflictException);
    await expect(repository.findById(id)).resolves.toMatchObject({
      roles: ["admin", "applicant"],
    });
  });

  it("lets one of two admins go, with their roles", async () => {
    const first = await repository.create(input);
    const second = await repository.create({
      ...input,
      email: "grace@example.com",
    });
    await repository.grantRole(first.id, "admin");
    await repository.grantRole(second.id, "admin");

    await expect(repository.delete(first.id)).resolves.toBe(true);

    await expect(
      testDatabase.database.select().from(userRoles),
    ).resolves.toHaveLength(2);
    await expect(repository.revokeRole(second.id, "admin")).rejects.toThrow(
      ConflictException,
    );
  });

  describe("audit log", () => {
    const entries = () => auditEntries(testDatabase.database);

    it("logs a sign-up with no causer, and never the password", async () => {
      const created = await repository.create(input);

      expect(entries()).toEqual([
        expect.objectContaining({
          event: "created",
          subjectType: "user",
          subjectId: created.id,
          causerId: null,
          changes: {
            attributes: {
              id: created.id,
              name: "Ada",
              email: "ada@example.com",
              emailVerifiedAt: null,
              roles: ["applicant"],
            },
          },
        }),
      ]);
    });

    it("logs only the changed columns, with the causer", async () => {
      const created = await repository.create(input);
      const causerId = await seedUser(testDatabase.database);

      await asUser(causerId, () =>
        repository.update({
          id: created.id,
          name: "Ada L.",
          email: input.email,
        }),
      );

      expect(entries()[1]).toMatchObject({
        event: "updated",
        causerId,
        changes: { old: { name: "Ada" }, attributes: { name: "Ada L." } },
      });
    });

    it("logs nothing for an update that changes nothing, or fails", async () => {
      const created = await repository.create(input);
      await repository.create({ ...input, email: "other@example.com" });

      await repository.update({ id: created.id, name: "Ada" });
      await repository.update({ id: created.id });
      await expect(
        repository.update({ id: created.id, email: "other@example.com" }),
      ).rejects.toThrow(ConflictException);

      expect(entries().map((entry) => entry.event)).toEqual([
        "created",
        "created",
      ]);
    });

    it("logs nothing for a password change", async () => {
      const created = await repository.create(input);

      await repository.updatePasswordHash(created.id, "new-hash");

      expect(entries()).toHaveLength(1);
    });

    it("logs a verified email address", async () => {
      const created = await repository.create(input);

      await repository.markEmailVerified(created.id, "old@example.com");
      await repository.markEmailVerified(created.id, input.email);

      expect(entries()[1]).toMatchObject({
        event: "updated",
        description: "Verified email address",
        changes: {
          old: { emailVerifiedAt: null },
          attributes: { emailVerifiedAt: expect.any(String) as unknown },
        },
      });
      expect(entries()).toHaveLength(2);
    });

    it("logs role changes, but not a grant that changes nothing", async () => {
      const created = await repository.create(input);

      await repository.grantRole(created.id, "registrar");
      await repository.grantRole(created.id, "registrar");
      await repository.revokeRole(created.id, "applicant");
      await repository.revokeRole(created.id, "applicant");

      expect(entries().slice(1)).toEqual([
        expect.objectContaining({
          event: "roles-assigned",
          changes: {
            old: { roles: ["applicant"] },
            attributes: { roles: ["applicant", "registrar"] },
          },
        }),
        expect.objectContaining({
          event: "roles-assigned",
          changes: {
            old: { roles: ["applicant", "registrar"] },
            attributes: { roles: ["registrar"] },
          },
        }),
      ]);
    });

    it("logs a delete with the old values, and nothing when it's refused", async () => {
      const admin = await repository.create(input);
      await repository.grantRole(admin.id, "admin");
      const other = await repository.create({
        ...input,
        email: "other@example.com",
      });

      await expect(repository.delete(admin.id)).rejects.toThrow(RuleViolation);
      await repository.delete(other.id);

      const last = entries().at(-1);
      expect(last).toMatchObject({
        event: "deleted",
        subjectId: other.id,
        changes: { old: { email: "other@example.com", roles: ["applicant"] } },
      });
      expect(
        entries().filter((entry) => entry.event === "deleted"),
      ).toHaveLength(1);
    });
  });
});
