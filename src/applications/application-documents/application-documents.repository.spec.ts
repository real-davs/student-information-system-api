import { auditEntries, auditing } from "../../../tests/helpers/audit.js";
import { ConflictException } from "@nestjs/common";
import { applicationDocuments } from "../../database/schema.js";
import { createTestDatabase } from "../../../tests/helpers/test-database.js";
import { caller, everything, rows } from "../../../tests/helpers/list.js";
import { applicationDocumentsList } from "./application-documents.list.js";
import {
  seedApplicant,
  seedApplication,
  seedUser,
} from "../../../tests/helpers/seed.js";
import { ApplicationDocumentsRepository } from "./application-documents.repository.js";
import { RuleViolation } from "../../lib/rule-violation.js";

describe("ApplicationDocumentsRepository", () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicationDocumentsRepository;

  const fields = {
    type: "identification" as const,
    remarks: null,
    originalName: "id.pdf",
    path: "a1b2.pdf",
    mimeType: "application/pdf",
    sizeBytes: 2048,
    status: "pending" as const,
    uploadedAt: "2026-11-27T08:00:00.000Z",
  };
  const missingId = "00000000-0000-4000-8000-000000000000";
  const open = { requireOpen: true };
  const any = { requireOpen: false };
  let ownerId: string;
  let input: typeof fields & { applicationId: string };

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicationDocumentsRepository(
      testDatabase.database,
      audit,
    );
  });

  beforeEach(async () => {
    await testDatabase.clear();
    ownerId = await seedUser(testDatabase.database);
    const applicantId = await seedApplicant(testDatabase.database, ownerId);
    input = {
      ...fields,
      applicationId: await seedApplication(testDatabase.database, applicantId),
    };
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("saves every file field and returns all but the storage path", async () => {
    const created = await repository.create(input);
    const { path, ...returned } = input;

    expect(created).toEqual({
      ...returned,
      id: expect.any(String) as unknown,
      verifiedAt: null,
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([
      created,
    ]);
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: created,
      access: { ownerId, open: true },
    });
    await expect(
      testDatabase.database
        .select({ path: applicationDocuments.path })
        .from(applicationDocuments),
    ).resolves.toEqual([{ path }]);
  });

  it("updates the type and remarks", async () => {
    const created = await repository.create(input);

    await expect(
      repository.update(
        { id: created.id, type: "photo", remarks: "Blurry" },
        any,
      ),
    ).resolves.toEqual({ ...created, type: "photo", remarks: "Blurry" });
  });

  it("returns null when the document does not exist", async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(
      repository.update({ id: missingId, remarks: "x" }, any),
    ).resolves.toBeNull();
  });

  it("rejects a value outside an enum", async () => {
    await expect(
      repository.create({ ...input, type: "unknown" as "photo" }),
    ).rejects.toMatchObject({
      cause: {
        message: "CHECK constraint failed: application_documents_type_check",
      },
    });
  });

  it("reports whether a delete removed a row", async () => {
    const { id } = await repository.create(input);

    await expect(repository.delete(id, any)).resolves.toBe(true);
    await expect(repository.delete(id, any)).resolves.toBe(false);
  });

  it("lists only the documents of one owner when asked to", async () => {
    const mine = await repository.create(input);
    const otherApplicant = await seedApplicant(testDatabase.database);
    await repository.create({
      ...input,
      applicationId: await seedApplication(
        testDatabase.database,
        otherApplicant,
      ),
    });

    await expect(rows(repository.findAll(everything()))).resolves.toHaveLength(
      2,
    );
    await expect(
      rows(repository.findAll(everything(), ownerId)),
    ).resolves.toEqual([mine]);
  });

  it("filters within the owner's documents, newest upload first", async () => {
    const older = await repository.create(input);
    const newer = await repository.create({
      ...input,
      type: "photo",
      uploadedAt: "2026-11-28T08:00:00.000Z",
    });
    const window = (raw: Record<string, string>) =>
      applicationDocumentsList.window(
        applicationDocumentsList.schema.parse(raw),
        caller("applicant"),
      );

    await expect(
      rows(repository.findAll(window({}), ownerId)),
    ).resolves.toEqual([newer, older]);
    await expect(
      rows(
        repository.findAll(
          window({ "filter[type]": "identification" }),
          ownerId,
        ),
      ),
    ).resolves.toEqual([older]);
    await expect(
      rows(
        repository.findAll(window({ "filter[status]": "verified" }), ownerId),
      ),
    ).resolves.toEqual([]);
  });

  // The service saw a draft, then it was submitted before the write.
  it("refuses draft-only writes once the application is submitted", async () => {
    const created = await repository.create(input);
    testDatabase.database.$client.exec(
      "update applications set status = 'submitted'",
    );

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
    await expect(
      repository.update({ id: created.id, remarks: "x" }, open),
    ).rejects.toThrow(ConflictException);
    await expect(repository.delete(created.id, open)).rejects.toThrow(
      ConflictException,
    );
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([
      created,
    ]);
    await expect(repository.delete(created.id, any)).resolves.toBe(true);
  });

  describe("audit log", () => {
    const entries = () => auditEntries(testDatabase.database);

    it("logs each write under the document, naming its application, never the path", async () => {
      const created = await asUser(ownerId, () => repository.create(input));
      await repository.update({ id: created.id, remarks: "Front side" }, open);
      await repository.delete(created.id, open);

      expect(entries()).toEqual([
        expect.objectContaining({
          event: "created",
          subjectType: "application-document",
          subjectId: created.id,
          causerId: ownerId,
          properties: { applicationId: input.applicationId },
        }),
        expect.objectContaining({
          event: "updated",
          changes: {
            old: { remarks: null },
            attributes: { remarks: "Front side" },
          },
          properties: { applicationId: input.applicationId },
        }),
        expect.objectContaining({
          event: "deleted",
          properties: { applicationId: input.applicationId },
        }),
      ]);
      expect(JSON.stringify(entries())).not.toContain(fields.path);
    });

    it("logs nothing when the application has left draft", async () => {
      const created = await repository.create(input);
      testDatabase.database.$client.exec(
        `update applications set status = 'submitted' where id = '${input.applicationId}'`,
      );

      await expect(
        repository.update({ id: created.id, remarks: "x" }, open),
      ).rejects.toThrow(RuleViolation);
      await expect(repository.delete(created.id, open)).rejects.toThrow(
        RuleViolation,
      );

      expect(entries().map((entry) => entry.event)).toEqual(["created"]);
    });
  });
});
