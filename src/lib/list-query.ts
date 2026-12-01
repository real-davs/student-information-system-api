import { and, asc, desc, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import z from 'zod';
import type { User } from '../users/entities/user.entity.js';
import { type SoftDeletable, trashedMode, trashedScope } from './lifecycle.js';
import { defined } from './utils.js';
import { validationException } from './validation-errors.js';

export const DEFAULT_PER_PAGE = 15;
export const MAX_PER_PAGE = 100;

/** A `filter[key]` a list accepts: how to read its value, and the condition it adds. */
export type ListFilter<V = unknown> = {
  schema: z.ZodType<V>;
  // Method syntax, so a ListFilter<string> is also a ListFilter<unknown>.
  where(value: V): SQL | undefined;
  /** Who may use it, when not everyone who may list. */
  allowed?: ((user: User) => boolean) | undefined;
};

/** Keeps the value type of a filter's schema and condition in step. */
export const filterBy = <V>(
  schema: z.ZodType<V>,
  where: (value: V) => SQL | undefined,
  allowed?: (user: User) => boolean,
): ListFilter<V> => ({ schema, where, allowed });

type ListSpec<Include extends string> = {
  /** Sortable keys and the column each sorts by. */
  sort: Record<string, SQLWrapper>;
  /** For example `-createdAt`. */
  defaultSort: string;
  /** Appended to every sort, so pages don't shift between equal values. */
  tiebreaker: SQLWrapper;
  filter?: Record<string, ListFilter>;
  /** Includable relations, and whether the caller's role may see them. */
  include?: Record<Include, (user: User) => boolean>;
  /**
   * For a soft-deletable table: lists hide deleted rows, and `filter[trashed]`
   * (`with` or `only`) shows them to callers who may restore.
   */
  trashed?: { table: SoftDeletable; allowed: (user: User) => boolean };
};

type SortTerm = { key: string; descending: boolean };

/** The query string after validation. */
export type ListQuery = {
  page: number;
  perPage: number;
  sort: SortTerm[];
  include: string[];
  filter: Record<string, unknown>;
};

/** What a repository needs to fetch one page. */
export type ListWindow<Include extends string = string> = {
  page: number;
  perPage: number;
  where: SQL | undefined;
  orderBy: SQL[];
  include: ReadonlySet<Include>;
};

/** The query string of a show route, after validation. */
export type ShowQuery = { include: string[] };

export type Page<T> = {
  data: T[];
  meta: { page: number; perPage: number; total: number; lastPage: number };
};

/**
 * Nulls count as the smallest value: first ascending, last descending (such as
 * applications not yet submitted, by `submittedAt`). PostgreSQL's default is the
 * other way round.
 */
const orderBy = (column: SQLWrapper, descending: boolean): SQL =>
  descending ? sql`${desc(column)} nulls last` : sql`${asc(column)} nulls first`;

const parseInclude = (raw: string | undefined): string[] =>
  raw ? [...new Set(raw.split(','))] : [];

const parseSort = (raw: string): SortTerm[] =>
  raw.split(',').map((term) => ({
    key: term.replace(/^-/, ''),
    descending: term.startsWith('-'),
  }));

/** A comma-separated list where every item is one of `allowed`. */
const allowList = (allowed: string[]) =>
  z
    .string()
    .optional()
    .superRefine((raw, ctx) => {
      if (raw === undefined) return;
      for (const item of raw.split(',')) {
        if (!allowed.includes(item.replace(/^-/, ''))) {
          ctx.addIssue({
            code: 'custom',
            message: allowed.length
              ? `"${item}" isn't one of: ${allowed.join(', ')}`
              : `"${item}" isn't allowed here`,
          });
        }
      }
    });

/**
 * One list route's query rules. `schema` validates the raw query string, so
 * anything outside an allow-list is a 422; `window()` turns the result into the
 * conditions, order and includes a repository applies.
 *
 * Express's simple query parser leaves `filter[status]` as a literal key.
 */
export function defineList<Include extends string = never>(spec: ListSpec<Include>) {
  const filters = spec.filter ?? {};
  // A Map, so a name finds only a declared include, never an inherited method.
  const includes = new Map<string, (user: User) => boolean>(
    Object.entries<(user: User) => boolean>(spec.include ?? {}),
  );
  const includeNames = [...includes.keys()];
  const isInclude = (name: string): name is Include => includes.has(name);
  const includeParam = allowList(includeNames).describe(
    `Comma-separated: ${includeNames.join(', ') || 'none'}.`,
  );

  const mayInclude = (name: string, user: User) => {
    const allowed = includes.get(name);
    return typeof allowed === 'function' && allowed(user);
  };

  const refusedIncludes = (names: string[], user: User) =>
    names
      .filter((name) => !mayInclude(name, user))
      .map((name) => ({ message: `"${name}" isn't allowed here`, path: ['include'] }));

  const schema = z
    .object({
      page: z.coerce.number().pipe(z.int32().min(1)).default(1),
      perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(DEFAULT_PER_PAGE),
      sort: allowList(Object.keys(spec.sort)).describe(
        `Comma-separated, "-" first for descending: ${Object.keys(spec.sort).join(', ')}. Default ${spec.defaultSort}.`,
      ),
      include: includeParam,
      ...Object.fromEntries(
        Object.entries(filters).map(([key, entry]) => [`filter[${key}]`, entry.schema.optional()]),
      ),
      ...(spec.trashed && { 'filter[trashed]': trashedMode.optional() }),
    })
    .strict()
    .transform(({ page, perPage, sort, include, ...rest }): ListQuery => ({
      page,
      perPage,
      sort: parseSort(sort ?? spec.defaultSort),
      include: parseInclude(include),
      filter: Object.fromEntries(
        Object.entries(rest)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => [key.slice('filter['.length, -1), value]),
      ),
    }));

  /**
   * An include the caller's role may not see is a 422, like an unknown one.
   * The repository ANDs `where` with the caller's ownership scope.
   */
  const window = (query: ListQuery, user: User): ListWindow<Include> => {
    const { trashed: rawTrashed, ...filter } = query.filter;
    const trashed = trashedMode.optional().parse(rawTrashed);

    const refused = [
      ...refusedIncludes(query.include, user),
      ...Object.keys(filter)
        .filter((key) => filters[key]?.allowed?.(user) === false)
        .map((key) => ({ message: 'Not allowed here', path: [`filter[${key}]`] })),
      ...(trashed && !spec.trashed?.allowed(user)
        ? [{ message: 'Not allowed here', path: ['filter[trashed]'] }]
        : []),
    ];
    if (refused.length) throw validationException(refused);

    return {
      page: query.page,
      perPage: query.perPage,
      where: and(
        spec.trashed && trashedScope(spec.trashed.table, trashed),
        ...Object.entries(filter).map(([key, value]) => defined(filters[key]).where(value)),
      ),
      orderBy: [
        ...query.sort.map(({ key, descending }) => orderBy(defined(spec.sort[key]), descending)),
        asc(spec.tiebreaker),
      ],
      include: new Set(query.include.filter(isInclude)),
    };
  };

  /** A show route accepts the list's includes, and nothing else. */
  const showSchema = z
    .object({ include: includeParam })
    .strict()
    .transform(({ include }): ShowQuery => ({ include: parseInclude(include) }));

  /** The includes of a show request, refused as on the list. */
  const showIncludes = (query: ShowQuery, user: User): ReadonlySet<Include> => {
    const refused = refusedIncludes(query.include, user);
    if (refused.length) throw validationException(refused);

    return new Set(query.include.filter(isInclude));
  };

  return { schema, window, showSchema, showIncludes };
}

export const offsetOf = ({ page, perPage }: Pick<ListWindow, 'page' | 'perPage'>) =>
  (page - 1) * perPage;

export const toPage = <T>(
  data: T[],
  total: number,
  { page, perPage }: Pick<ListWindow, 'page' | 'perPage'>,
): Page<T> => ({
  data,
  meta: {
    page,
    perPage,
    total,
    lastPage: Math.max(1, Math.ceil(total / perPage)),
  },
});
