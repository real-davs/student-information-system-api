import { and, eq, or, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import z from 'zod';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { gender } from '../lib/enums/gender.js';
import { defineList, filterBy } from '../lib/list-query.js';
import { can } from '../lib/permissions.js';
import { user } from '../users/entities/user.entity.js';
import { applicant } from './entities/applicant.entity.js';

const MAX_SEARCH_WORDS = 5;

/** Partial and case-insensitive. strpos() needs no escaping, unlike LIKE. */
const contains = (column: SQLWrapper, part: string): SQL =>
  sql`strpos(lower(${column}), lower(${part})) > 0`;

const partial = (column: SQLWrapper) =>
  filterBy(z.string().trim().min(1), (part) => contains(column, part));

const searched = [
  applicants.firstName,
  applicants.middleName,
  applicants.lastName,
  applicants.suffix,
  applicants.email,
];

export const searchTerm = z.string().trim().max(100);

/** Every word must appear in one of the searched columns. A blank search matches all. */
export const matchesSearch = (search: string) =>
  and(
    ...search
      .normalize('NFC')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, MAX_SEARCH_WORDS)
      .map((word) => or(...searched.map((column) => contains(column, word)))),
  );

/** `GET /applicants`. Whose profiles is decided by `listScope`. */
export const applicantsList = defineList<'user'>({
  sort: {
    lastName: applicants.lastName,
    firstName: applicants.firstName,
    createdAt: applicants.createdAt,
  },
  defaultSort: 'lastName',
  tiebreaker: applicants.id,
  filter: {
    id: filterBy(z.uuid(), (id) => eq(applicants.id, id)),
    firstName: partial(applicants.firstName),
    lastName: partial(applicants.lastName),
    email: partial(applicants.email),
    gender: filterBy(z.enum(gender), (value) => eq(applicants.gender, value)),
    search: filterBy(searchTerm, matchesSearch),
  },
  // Only those who may list accounts (`UserPolicy.list`) see them here.
  include: { user: (caller) => can(caller, 'users.view') },
  trashed: { table: applicants, allowed: (caller) => can(caller, 'applicants.restore') },
});

export const applicantListItem = applicant
  .extend({ user: user.optional() })
  .meta({ id: 'ApplicantListItem' });

export type ApplicantListItem = z.infer<typeof applicantListItem>;
