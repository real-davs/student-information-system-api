import { ConflictException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/pglite';
import type { Transaction } from '../database/database.js';
import {
  activate,
  deactivate,
  forceDelete,
  notDeleted,
  requireActive,
  restore,
  softDelete,
  trashedScope,
} from './lifecycle.js';
import { RuleViolation } from './rule-violation.js';
import { defined } from './utils.js';

// A throwaway catalog table, standing in for departments and the like.
const things = pgTable('things', {
  id: text().primaryKey(),
  deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
  deactivatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
});

describe('record lifecycle', () => {
  const database = drizzle();
  const inTransaction = <T>(write: (tx: Transaction) => Promise<T>) => database.transaction(write);

  const ids = async () =>
    (await database.select({ id: things.id }).from(things).where(notDeleted(things))).map((row) => row.id).toSorted();
  const row = async (id: string) => (await database.select().from(things).where(eq(things.id, id)))[0];

  beforeAll(async () => {
    await database.$client.exec(`
      create table things (id text primary key, "deletedAt" timestamptz(3), "deactivatedAt" timestamptz(3));
      create table parts (
        id text primary key,
        "thingId" text not null references things(id) on delete restrict
      );
    `);
  });

  beforeEach(async () => {
    await database.$client.exec(`
      delete from parts;
      delete from things;
      insert into things (id) values ('a'), ('b');
    `);
  });

  afterAll(() => database.$client.close());

  it('hides a soft-deleted row from reads, and restores it', async () => {
    await expect(inTransaction((tx) => softDelete(tx, things, 'a'))).resolves.toBe(true);
    await expect(ids()).resolves.toEqual(['b']);
    expect((await row('a'))?.deletedAt).toBeInstanceOf(Date);

    // Already deleted, or never there: nothing to delete.
    await expect(inTransaction((tx) => softDelete(tx, things, 'a'))).resolves.toBe(false);
    await expect(inTransaction((tx) => softDelete(tx, things, 'zz'))).resolves.toBe(false);

    await expect(inTransaction((tx) => restore(tx, things, 'a'))).resolves.toBe(true);
    await expect(ids()).resolves.toEqual(['a', 'b']);
    await expect(inTransaction((tx) => restore(tx, things, 'zz'))).resolves.toBe(false);
  });

  it('lists live, deleted or all rows by trashed mode', async () => {
    await inTransaction((tx) => softDelete(tx, things, 'a'));
    const select = async (mode?: 'with' | 'only') =>
      (await database.select({ id: things.id }).from(things).where(trashedScope(things, mode)))
        .map((found) => found.id)
        .toSorted();

    await expect(select()).resolves.toEqual(['b']);
    await expect(select('only')).resolves.toEqual(['a']);
    await expect(select('with')).resolves.toEqual(['a', 'b']);
  });

  it('force deletes only a soft-deleted row (record-not-deleted)', async () => {
    const attempt = () => inTransaction((tx) => forceDelete(tx, things, 'a', 'In use.'));

    await expect(attempt()).rejects.toThrow(RuleViolation);
    await expect(attempt()).rejects.toThrow(expect.objectContaining({ rule: 'record-not-deleted' }));

    await inTransaction((tx) => softDelete(tx, things, 'a'));
    await expect(attempt()).resolves.toBe(true);
    await expect(row('a')).resolves.toBeUndefined();
    await expect(attempt()).resolves.toBe(false);
  });

  it('refuses to force delete a row others reference, with a plain 409', async () => {
    await database.$client.exec(`insert into parts (id, "thingId") values ('p', 'b')`);
    await inTransaction((tx) => softDelete(tx, things, 'b'));

    const attempt = () => inTransaction((tx) => forceDelete(tx, things, 'b', 'In use.'));

    await expect(attempt()).rejects.toThrow(ConflictException);
    await expect(attempt()).rejects.not.toThrow(RuleViolation);
    await expect(row('b')).resolves.toBeDefined();
  });

  it('deactivates and activates, and blocks new use while deactivated', async () => {
    await expect(inTransaction((tx) => deactivate(tx, things, 'a'))).resolves.toBe(true);
    const first = defined(await row('a')).deactivatedAt;
    expect(first).toBeInstanceOf(Date);

    // Deactivating again keeps the first time.
    await inTransaction((tx) => deactivate(tx, things, 'a'));
    expect(defined(await row('a')).deactivatedAt).toEqual(first);
    const deactivated = defined(await row('a'));
    expect(() => requireActive(deactivated, 'The department')).toThrow(
      expect.objectContaining({
        rule: 'record-deactivated',
        message: 'The department is deactivated.',
      }),
    );

    await expect(inTransaction((tx) => activate(tx, things, 'a'))).resolves.toBe(true);
    const active = defined(await row('a'));
    expect(() => requireActive(active)).not.toThrow();
    await expect(inTransaction((tx) => deactivate(tx, things, 'zz'))).resolves.toBe(false);
  });
});
