import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";

describe("record_ownership migration", () => {
  const all = join(import.meta.dirname, "../../drizzle");
  let earlier: string;

  beforeAll(() => {
    earlier = mkdtempSync(join(tmpdir(), "migrations-"));
    const names = readdirSync(all).toSorted();
    const target = names.findIndex((name) =>
      name.endsWith("_record_ownership"),
    );
    for (const name of names.slice(0, target)) {
      cpSync(join(all, name), join(earlier, name), { recursive: true });
    }
  });

  afterAll(() => {
    rmSync(earlier, { recursive: true, force: true });
  });

  /** A database as it was before this migration, with one account. */
  const before = () => {
    const database = drizzle({ connection: ":memory:" });
    migrate(database, { migrationsFolder: earlier });
    database.$client.exec(
      "insert into users (id, email, name, password, updated_at) values ('u1', 'a@example.com', 'Ada', 'x', 0)",
    );
    return database;
  };
  const count = (database: ReturnType<typeof before>, table: string) =>
    database.$client.prepare(`select count(*) as n from ${table}`).get();

  it("applies to a database with accounts and no records", () => {
    const database = before();

    migrate(database, { migrationsFolder: all });

    expect(count(database, "users")).toMatchObject({ n: 1 });
    expect(database.$client.prepare("pragma foreign_key_check").all()).toEqual(
      [],
    );
    expect(database.$client.prepare("pragma foreign_keys").get()).toMatchObject(
      { foreign_keys: 1 },
    );
    database.$client.close();
  });

  it("stops, keeping the data, when records have no owner to get", () => {
    const database = before();
    database.$client.exec(
      "insert into applications (id, intake_school_year, status, submitted_at, consent, updated_at) values ('a1', 2027, 'draft', 0, 1, 0)",
    );

    // Drizzle puts the driver's error in `cause`.
    expect(() => migrate(database, { migrationsFolder: all })).toThrow(
      expect.objectContaining({
        cause: expect.objectContaining({
          message: expect.stringContaining("NOT NULL") as unknown,
        }) as unknown,
      }),
    );

    expect(count(database, "applications")).toMatchObject({ n: 1 });
    database.$client.close();
  });
});
