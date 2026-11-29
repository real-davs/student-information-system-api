import { auditEntries, auditing } from "../../tests/helpers/audit.js";
import { createTestDatabase } from "../../tests/helpers/test-database.js";

describe("AuditService", () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;

  const subject = { type: "user" as const, id: "u1" };
  const entries = () => auditEntries(testDatabase.database);
  const record = (entry: Omit<Parameters<typeof audit.record>[1], "subject">) =>
    testDatabase.database.transaction((tx) =>
      audit.record(tx, { subject, ...entry }),
    );

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("writes the entry with dates as ISO strings and no causer outside a request", () => {
    const at = new Date("2026-11-28T08:00:00.000Z");

    expect(
      record({
        event: "created",
        description: "Created user",
        attributes: { name: "Ada", emailVerifiedAt: at, nickname: undefined },
        properties: { source: "script" },
      }),
    ).toBe(true);

    expect(entries()).toEqual([
      {
        id: expect.any(Number) as unknown,
        event: "created",
        description: "Created user",
        subjectType: "user",
        subjectId: "u1",
        causerId: null,
        changes: {
          attributes: { name: "Ada", emailVerifiedAt: at.toISOString() },
        },
        properties: { source: "script" },
        createdAt: expect.any(Date) as unknown,
      },
    ]);
  });

  it("takes the causer from the signed-in user", () => {
    asUser("causer-1", () =>
      record({ event: "deleted", description: "Deleted user", old: {} }),
    );

    expect(entries()[0]?.causerId).toBe("causer-1");
  });

  it("never logs passwords, tokens, storage paths or timestamps", () => {
    record({
      event: "created",
      description: "Created",
      attributes: {
        name: "Ada",
        password: "hash",
        path: "a1b2.pdf",
        resetToken: "t",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      properties: { accessToken: "t", applicationId: "a1" },
    });

    expect(entries()[0]).toMatchObject({
      changes: { attributes: { name: "Ada" } },
      properties: { applicationId: "a1" },
    });
  });

  it("keeps only the changed keys of an update", () => {
    const at = new Date("2026-11-28T08:00:00.000Z");

    record({
      event: "updated",
      description: "Updated",
      old: { name: "Ada", roles: ["admin"], seenAt: at, note: null },
      attributes: {
        name: "Ada L.",
        roles: ["admin"],
        seenAt: new Date(at),
        note: "hi",
      },
    });

    expect(entries()[0]?.changes).toEqual({
      old: { name: "Ada", note: null },
      attributes: { name: "Ada L.", note: "hi" },
    });
  });

  it("skips an update that changed nothing worth logging", () => {
    expect(
      record({
        event: "updated",
        description: "Updated",
        old: { name: "Ada", password: "a" },
        attributes: { name: "Ada", password: "b" },
      }),
    ).toBe(false);

    expect(entries()).toEqual([]);
  });

  it("leaves no entry when the transaction rolls back", () => {
    expect(() =>
      testDatabase.database.transaction((tx) => {
        audit.record(tx, {
          subject,
          event: "created",
          description: "Created",
          attributes: { name: "Ada" },
        });
        throw new Error("rolled back");
      }),
    ).toThrow("rolled back");

    expect(entries()).toEqual([]);
  });
});
