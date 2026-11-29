import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defined } from "../lib/utils.js";

describe("user_roles migration", () => {
  it("gives every existing user the applicant role", () => {
    const folder = join(import.meta.dirname, "../../drizzle");
    const migrations = readdirSync(folder).toSorted();
    const target = migrations.findIndex((name) => name.endsWith("_user_roles"));
    const database = new DatabaseSync(":memory:");
    const apply = (name: string) =>
      database.exec(readFileSync(join(folder, name, "migration.sql"), "utf8"));

    migrations.slice(0, target).forEach(apply);
    database.exec(
      "insert into users (id, email, name, password, updated_at) values ('u1', 'a@example.com', 'Ada', 'x', 0), ('u2', 'g@example.com', 'Grace', 'x', 0)",
    );
    apply(defined(migrations[target]));

    expect(
      database.prepare("select * from user_roles order by user_id").all(),
    ).toMatchObject([
      { user_id: "u1", role: "applicant" },
      { user_id: "u2", role: "applicant" },
    ]);
    database.close();
  });
});
