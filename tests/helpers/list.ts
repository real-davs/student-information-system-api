import type { ListQuery, ListWindow, Page } from '../../src/lib/list-query.js';
import type { User } from '../../src/users/entities/user.entity.js';

/** A caller for `list.window()`, which only reads the roles. */
export const caller = (...roles: User['roles']): User => ({
  id: '00000000-0000-4000-8000-0000000000ca',
  name: 'Caller',
  email: 'caller@example.com',
  emailVerifiedAt: null,
  deactivatedAt: null,
  roles,
});

/** A window over every row, unsorted and with no includes. */
export const everything = <I extends string = never>(): ListWindow<I> => ({
  page: 1,
  perPage: 100,
  where: undefined,
  orderBy: [],
  include: new Set<I>(),
});

/** The rows of a page. */
export const rows = async <T>(page: Promise<Page<T>>): Promise<T[]> => (await page).data;

/** A validated query string with the defaults, as the controller receives it. */
export const listQuery = (overrides: Partial<ListQuery> = {}): ListQuery => ({
  page: 1,
  perPage: 15,
  sort: [],
  include: [],
  filter: {},
  ...overrides,
});
