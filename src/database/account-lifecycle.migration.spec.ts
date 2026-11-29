import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defined } from '../lib/utils.js';

describe('account_lifecycle migration', () => {
  it('keeps every user, their password and what points at them', () => {
    const folder = join(import.meta.dirname, '../../drizzle');
    const migrations = readdirSync(folder).toSorted();
    const target = migrations.findIndex((name) => name.endsWith('_account_lifecycle'));
    const database = new DatabaseSync(':memory:');
    const apply = (name: string) => database.exec(readFileSync(join(folder, name, 'migration.sql'), 'utf8'));

    migrations.slice(0, target).forEach(apply);
    database.exec(
      "insert into users (id, email, name, password, updated_at) values ('u1', 'a@example.com', 'Ada', 'hash', 0)",
    );
    database.exec("insert into user_roles (user_id, role) values ('u1', 'applicant')");
    apply(defined(migrations[target]));

    expect(database.prepare('select * from users').all()).toMatchObject([
      { id: 'u1', password: 'hash', deactivated_at: null },
    ]);
    expect(database.prepare('select * from user_roles').all()).toMatchObject([{ user_id: 'u1', role: 'applicant' }]);
    // A staff-created account has no password until it sets one.
    database.exec("insert into users (id, email, name, updated_at) values ('u2', 'g@example.com', 'Grace', 0)");
    database.close();
  });
});
