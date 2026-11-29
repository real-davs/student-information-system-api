import { ConflictException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-sqlite";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { deactivatedAt, deletedAt } from "../database/schema.js";
import {
  activate,
  deactivate,
  forceDelete,
  notDeleted,
  requireActive,
  restore,
  softDelete,
  trashedScope,
} from "./lifecycle.js";
import { RuleViolation } from "./rule-violation.js";
import { defined } from "./utils.js";

// A throwaway catalog table, standing in for departments and the like.
const things = sqliteTable("things", {
  id: text().primaryKey(),
  deletedAt: deletedAt(),
  deactivatedAt: deactivatedAt(),
});

describe("record lifecycle", () => {
  const database = drizzle({ connection: ":memory:" });
  const inTransaction = <T>(
    write: Parameters<typeof database.transaction<T>>[0],
  ) => database.transaction(write);

  const ids = () =>
    database
      .select({ id: things.id })
      .from(things)
      .where(notDeleted(things))
      .all()
      .map((row) => row.id);
  const row = (id: string) =>
    database.select().from(things).where(eq(things.id, id)).get();

  beforeAll(() => {
    database.$client.exec(`
      create table things (id text primary key, deletedAt integer, deactivatedAt integer);
      create table parts (
        id text primary key,
        thingId text not null references things(id) on delete restrict
      );
    `);
  });

  beforeEach(() => {
    database.$client.exec(`
      delete from parts;
      delete from things;
      insert into things (id) values ('a'), ('b');
    `);
  });

  afterAll(() => database.$client.close());

  it("hides a soft-deleted row from reads, and restores it", () => {
    expect(inTransaction((tx) => softDelete(tx, things, "a"))).toBe(true);
    expect(ids()).toEqual(["b"]);
    expect(row("a")?.deletedAt).toBeInstanceOf(Date);

    // Already deleted, or never there: nothing to delete.
    expect(inTransaction((tx) => softDelete(tx, things, "a"))).toBe(false);
    expect(inTransaction((tx) => softDelete(tx, things, "zz"))).toBe(false);

    expect(inTransaction((tx) => restore(tx, things, "a"))).toBe(true);
    expect(ids()).toEqual(["a", "b"]);
    expect(inTransaction((tx) => restore(tx, things, "zz"))).toBe(false);
  });

  it("lists live, deleted or all rows by trashed mode", () => {
    inTransaction((tx) => softDelete(tx, things, "a"));
    const select = (mode?: "with" | "only") =>
      database
        .select({ id: things.id })
        .from(things)
        .where(trashedScope(things, mode))
        .all()
        .map((found) => found.id)
        .toSorted();

    expect(select()).toEqual(["b"]);
    expect(select("only")).toEqual(["a"]);
    expect(select("with")).toEqual(["a", "b"]);
  });

  it("force deletes only a soft-deleted row (record-not-deleted)", () => {
    const attempt = () =>
      inTransaction((tx) => forceDelete(tx, things, "a", "In use."));

    expect(attempt).toThrow(RuleViolation);
    expect(attempt).toThrow(
      expect.objectContaining({ rule: "record-not-deleted" }),
    );

    inTransaction((tx) => softDelete(tx, things, "a"));
    expect(attempt()).toBe(true);
    expect(row("a")).toBeUndefined();
    expect(inTransaction((tx) => forceDelete(tx, things, "a", "In use."))).toBe(
      false,
    );
  });

  it("refuses to force delete a row others reference, with a plain 409", () => {
    database.$client.exec(`insert into parts (id, thingId) values ('p', 'b')`);
    inTransaction((tx) => softDelete(tx, things, "b"));

    const attempt = () =>
      inTransaction((tx) => forceDelete(tx, things, "b", "In use."));

    expect(attempt).toThrow(ConflictException);
    expect(attempt).not.toThrow(RuleViolation);
    expect(row("b")).toBeDefined();
  });

  it("deactivates and activates, and blocks new use while deactivated", () => {
    expect(inTransaction((tx) => deactivate(tx, things, "a"))).toBe(true);
    const first = defined(row("a")).deactivatedAt;
    expect(first).toBeInstanceOf(Date);

    // Deactivating again keeps the first time.
    inTransaction((tx) => deactivate(tx, things, "a"));
    expect(defined(row("a")).deactivatedAt).toEqual(first);
    expect(() => requireActive(defined(row("a")), "The department")).toThrow(
      expect.objectContaining({
        rule: "record-deactivated",
        message: "The department is deactivated.",
      }),
    );

    expect(inTransaction((tx) => activate(tx, things, "a"))).toBe(true);
    expect(() => requireActive(defined(row("a")))).not.toThrow();
    expect(inTransaction((tx) => deactivate(tx, things, "zz"))).toBe(false);
  });
});
