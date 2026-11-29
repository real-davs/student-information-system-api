import { auditing } from "../../tests/helpers/audit.js";
import { caller } from "../../tests/helpers/list.js";
import { seedUser } from "../../tests/helpers/seed.js";
import { createTestDatabase } from "../../tests/helpers/test-database.js";
import type { AuditEntry } from "./audit.service.js";
import { auditLogList } from "./audit-log.list.js";
import { AuditLogRepository } from "./audit-log.repository.js";

describe("AuditLogRepository", () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: AuditLogRepository;

  const record = (entry: AuditEntry) =>
    testDatabase.database.transaction((tx) => audit.record(tx, entry));

  const list = (raw: Record<string, string> = {}) =>
    repository.findAll(
      auditLogList.window(auditLogList.schema.parse(raw), caller("registrar")),
    );
  const ids = async (raw: Record<string, string> = {}) =>
    (await list(raw)).data.map((entry) => entry.subjectId);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new AuditLogRepository(testDatabase.database);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  const application = (id: string, event: AuditEntry["event"] = "created") =>
    record({
      subject: { type: "application", id },
      event,
      description: "Application",
      attributes: { status: "draft" },
    });
  const document = (id: string, applicationId: string) =>
    record({
      subject: { type: "application-document", id },
      event: "deleted",
      description: "Deleted application document",
      old: { type: "photo" },
      properties: { applicationId },
    });

  it("lists newest first, paged", async () => {
    application("a1");
    application("a2");
    application("a3");

    const page = await list({ perPage: "2" });

    expect(page.meta).toEqual({ page: 1, perPage: 2, total: 3, lastPage: 2 });
    expect(page.data.map((entry) => entry.subjectId)).toEqual(["a3", "a2"]);
    expect(page.data[0]).toEqual({
      id: expect.any(Number) as unknown,
      event: "created",
      description: "Application",
      subjectType: "application",
      subjectId: "a3",
      causerId: null,
      changes: { attributes: { status: "draft" } },
      properties: null,
      createdAt: expect.any(String) as unknown,
    });
    await expect(ids({ sort: "id" })).resolves.toEqual(["a1", "a2", "a3"]);
  });

  it("returns one application's history, with its removed documents", async () => {
    application("a1");
    document("d1", "a1");
    application("a2");
    document("d2", "a2");
    application("a1", "submitted");

    await expect(ids({ "filter[applicationId]": "a1" })).resolves.toEqual([
      "a1",
      "d1",
      "a1",
    ]);
  });

  it("filters by subject, event, causer and time", async () => {
    const causerId = await seedUser(testDatabase.database);
    application("a1");
    asUser(causerId, () => application("a2", "submitted"));
    document("d1", "a1");

    await expect(
      ids({ "filter[subjectType]": "application-document" }),
    ).resolves.toEqual(["d1"]);
    await expect(ids({ "filter[subjectId]": "a2" })).resolves.toEqual(["a2"]);
    await expect(ids({ "filter[event]": "submitted" })).resolves.toEqual([
      "a2",
    ]);
    await expect(ids({ "filter[causerId]": causerId })).resolves.toEqual([
      "a2",
    ]);
    await expect(
      ids({ "filter[createdFrom]": "2999-01-01T00:00:00Z" }),
    ).resolves.toEqual([]);
    await expect(
      ids({ "filter[createdTo]": "2999-01-01T00:00:00Z" }),
    ).resolves.toHaveLength(3);
  });

  it("includes the causer only when asked", async () => {
    const causerId = await seedUser(testDatabase.database);
    asUser(causerId, () => application("a1"));
    application("a2");

    const plain = await list();
    expect(plain.data[0]).not.toHaveProperty("causer");

    const included = await list({ include: "causer", sort: "id" });
    expect(included.data.map((entry) => entry.causer)).toEqual([
      { id: causerId, name: "Seed" },
      null,
    ]);
  });

  it("refuses filters and sorts outside its allow-lists", () => {
    for (const raw of [
      { sort: "event" },
      { "filter[subjectType]": "course" },
      { "filter[description]": "x" },
      { include: "subject" },
    ]) {
      expect(auditLogList.schema.safeParse(raw).success).toBe(false);
    }
  });
});
