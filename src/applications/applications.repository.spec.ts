import type { Db } from "../prisma/prisma.module.js";
import { ApplicationsRepository } from "./applications.repository.js";

describe("ApplicationsRepository", () => {
  const first = vi.fn();
  const update = vi.fn();
  const del = vi.fn();
  const Application = {
    create: vi.fn(),
    all: vi.fn(),
    whereUnique: vi.fn(() => ({ first, update, delete: del })),
  };
  const repository = new ApplicationsRepository({
    orm: { public: { Application } },
  } as unknown as Db);

  const submittedAt = new Date("2026-11-27T08:00:00.000Z");
  const row = {
    id: "app1",
    intakeSchoolYear: 2027,
    status: "draft",
    lastCompletedStep: 1,
    consent: true,
    submittedAt,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps rows and returns submittedAt as an ISO string", async () => {
    Application.all.mockResolvedValueOnce([row]);

    await expect(repository.findAll()).resolves.toEqual([
      { ...row, submittedAt: "2026-11-27T08:00:00.000Z" },
    ]);
  });

  it("creates an application stamped with the current time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(submittedAt);
    Application.create.mockResolvedValueOnce(row);

    try {
      await repository.create({
        intakeSchoolYear: 2027,
        status: "draft",
        lastCompletedStep: 1,
        consent: true,
      });
    } finally {
      vi.useRealTimers();
    }

    expect(Application.create).toHaveBeenCalledWith(
      expect.objectContaining({ submittedAt }),
    );
  });

  it("returns null when the application does not exist", async () => {
    first.mockResolvedValueOnce(null);

    await expect(repository.findById("missing")).resolves.toBeNull();
  });

  it("returns null on update when the application does not exist", async () => {
    first.mockResolvedValueOnce(null);

    await expect(
      repository.update({ id: "missing", lastCompletedStep: 2 }),
    ).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("updates an existing application", async () => {
    first.mockResolvedValueOnce(row);
    update.mockResolvedValueOnce({ ...row, lastCompletedStep: 2 });

    const result = await repository.update({
      id: "app1",
      lastCompletedStep: 2,
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ lastCompletedStep: 2 }),
    );
    expect(result?.lastCompletedStep).toBe(2);
  });

  it("reports whether a delete removed a row", async () => {
    del.mockResolvedValueOnce(row);
    await expect(repository.delete("app1")).resolves.toBe(true);

    del.mockResolvedValueOnce(null);
    await expect(repository.delete("missing")).resolves.toBe(false);
  });
});
