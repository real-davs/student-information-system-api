import { StandardSchemaValidationPipe, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import z from 'zod';
import type { User } from '../users/entities/user.entity.js';
import { defineList, filterBy, type ListQuery, type ListWindow, toPage } from './list-query.js';
import { validationException } from './validation-errors.js';

const things = pgTable('things', {
  id: text().primaryKey(),
  name: text().notNull(),
  size: integer().notNull(),
  deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
});

const userWith = (...roles: User['roles']): User => ({
  id: 'u1',
  name: 'Ada',
  email: 'ada@example.com',
  emailVerifiedAt: null,
  deactivatedAt: null,
  roles,
});
const admin = userWith('admin');
const applicant = userWith('applicant');

const list = defineList<'owner'>({
  sort: { name: things.name, size: things.size },
  defaultSort: '-size',
  tiebreaker: things.id,
  filter: { name: filterBy(z.string(), (name) => eq(things.name, name)) },
  include: { owner: (user) => user.roles.includes('admin') },
  trashed: { table: things, allowed: (user) => user.roles.includes('admin') },
});

const pipe = new StandardSchemaValidationPipe({
  exceptionFactory: validationException,
});

/** The query string through the global pipe, as a controller gets it. */
const parse = (raw: Record<string, unknown>): Promise<ListQuery> =>
  pipe.transform(raw as never, { type: 'query', schema: list.schema } as never);

/** The 422 body for a query string the pipe refuses. */
const refusal = (raw: Record<string, unknown>) =>
  parse(raw).then(
    () => expect.fail('expected a 422'),
    (error: unknown) => {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      return (error as UnprocessableEntityException).getResponse();
    },
  );

// Only builds SQL: it never connects.
const database = drizzle.mock();

/** The SQL a page query over `things` would run. */
const toSql = ({ where, orderBy }: ListWindow) =>
  database
    .select()
    .from(things)
    .where(where)
    .orderBy(...orderBy)
    .toSQL();

describe('defineList', () => {
  it('defaults to the first page of 15, in the default order', async () => {
    await expect(parse({})).resolves.toEqual({
      page: 1,
      perPage: 15,
      sort: [{ key: 'size', descending: true }],
      include: [],
      filter: {},
    });
  });

  it('reads page, perPage, sort, include and filters from the query string', async () => {
    await expect(
      parse({
        page: '3',
        perPage: '100',
        sort: 'name,-size',
        include: 'owner',
        'filter[name]': 'box',
      }),
    ).resolves.toEqual({
      page: 3,
      perPage: 100,
      sort: [
        { key: 'name', descending: false },
        { key: 'size', descending: true },
      ],
      include: ['owner'],
      filter: { name: 'box' },
    });
  });

  it.each([
    [{ perPage: '101' }, 'perPage'],
    [{ perPage: '0' }, 'perPage'],
    [{ page: '0' }, 'page'],
    [{ sort: 'colour' }, 'sort'],
    [{ sort: 'name,-colour' }, 'sort'],
    [{ include: 'everything' }, 'include'],
  ])('refuses %o with a 422 on %s', async (raw, field) => {
    await expect(refusal(raw)).resolves.toMatchObject({
      errors: [{ path: field }],
    });
  });

  it('refuses an unknown filter or parameter with a 422', async () => {
    await expect(refusal({ 'filter[colour]': 'red' })).resolves.toMatchObject({
      message: 'Validation failed',
    });
    await expect(refusal({ limit: '5' })).resolves.toMatchObject({
      message: 'Validation failed',
    });
  });

  it('refuses a repeated parameter', async () => {
    await expect(refusal({ sort: ['name', 'size'] })).resolves.toMatchObject({
      errors: [{ path: 'sort' }],
    });
  });

  it("refuses an include the caller's role may not see", async () => {
    const query = await parse({ include: 'owner' });

    expect(list.window(query, admin).include).toEqual(new Set(['owner']));
    expect(() => list.window(query, applicant)).toThrow(UnprocessableEntityException);
    let refused: unknown;
    try {
      list.window(query, applicant);
    } catch (error) {
      refused = error;
    }
    expect(refused).toMatchObject({
      response: {
        errors: [{ path: 'include', message: '"owner" isn\'t allowed here' }],
      },
    });
  });

  it('refuses a filter the caller may not use', async () => {
    const guarded = defineList({
      sort: { name: things.name },
      defaultSort: 'name',
      tiebreaker: things.id,
      filter: {
        name: filterBy(
          z.string(),
          (name) => eq(things.name, name),
          (user) => user.roles.includes('admin'),
        ),
      },
    });
    const query = guarded.schema.parse({ 'filter[name]': 'a' });

    expect(guarded.window(query, admin).where).toBeDefined();
    expect(() => guarded.window(query, applicant)).toThrow(UnprocessableEntityException);
  });

  it("takes the list's includes on a show, and nothing else", () => {
    const query = list.showSchema.parse({ include: 'owner,owner' });

    expect([...list.showIncludes(query, admin)]).toEqual(['owner']);
    expect(() => list.showIncludes(query, applicant)).toThrow(UnprocessableEntityException);
    expect(list.showSchema.safeParse({ include: 'colour' }).success).toBe(false);
    expect(list.showSchema.safeParse({ sort: 'name' }).success).toBe(false);
    expect([...list.showIncludes(list.showSchema.parse({}), applicant)]).toEqual([]);
  });

  // The schema refuses these first. The lookup mustn't depend on that.
  it.each(['toString', 'constructor', '__defineGetter__'])(
    'refuses the inherited name %s as an include, even unvalidated',
    (name) => {
      const query = { ...list.schema.parse({}), include: [name] };

      expect(() => list.window(query, admin)).toThrow(UnprocessableEntityException);
      expect(() => list.showIncludes({ include: [name] }, admin)).toThrow(UnprocessableEntityException);
    },
  );

  it('hides deleted rows unless a caller who may restore asks for them', async () => {
    const live = list.window(await parse({}), applicant);
    expect(toSql(live).sql).toContain('"deletedAt" is null');

    const only = list.window(await parse({ 'filter[trashed]': 'only' }), admin);
    expect(toSql(only).sql).toContain('"deletedAt" is not null');

    const all = list.window(await parse({ 'filter[trashed]': 'with' }), admin);
    expect(all.where).toBeUndefined();

    await expect(refusal({ 'filter[trashed]': 'all' })).resolves.toMatchObject({
      message: 'Validation failed',
    });
    const asking = await parse({ 'filter[trashed]': 'with' });
    expect(() => list.window(asking, applicant)).toThrow(UnprocessableEntityException);
  });

  it('adds filters to the conditions, and the tiebreaker to every order', async () => {
    const window = list.window(await parse({ 'filter[name]': 'box', sort: 'name' }), admin);

    const { sql, params } = toSql(window);
    expect(sql).toContain('"name" = $1');
    expect(params).toContain('box');
    expect(sql).toMatch(/order by "things"\."name" asc nulls first, "things"\."id" asc$/);
  });
});

describe('toPage', () => {
  it('counts the pages, with at least one', () => {
    expect(toPage(['a', 'b'], 31, { page: 2, perPage: 15 }).meta).toEqual({
      page: 2,
      perPage: 15,
      total: 31,
      lastPage: 3,
    });
    expect(toPage([], 0, { page: 1, perPage: 15 }).meta.lastPage).toBe(1);
  });
});
