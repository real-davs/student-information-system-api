import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  integer,
  pgEnum,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { termKind } from '../../../lib/enums/term-kind.js';

export const termKindEnum = pgEnum('term_kind', termKind);

export const terms = snakeCase.table(
  'terms',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    schoolYear: integer().notNull(),
    term: termKindEnum().notNull(),
    startsOn: date({ mode: 'string' }).notNull(),
    endsOn: date({ mode: 'string' }).notNull(),
    // Null means no default; a midyear term gets 6 when none is given.
    defaultUnitLimit: integer(),
    // Set only through POST /terms/:id/current.
    isCurrent: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique('terms_school_year_term_key').on(table.schoolYear, table.term),
    // At most one current term.
    uniqueIndex('terms_is_current_key')
      .on(table.isCurrent)
      .where(sql`${table.isCurrent}`),
    check('terms_school_year_check', sql`${table.schoolYear} between 2000 and 2100`),
    check('terms_dates_check', sql`${table.endsOn} > ${table.startsOn}`),
    check('terms_default_unit_limit_check', sql`${table.defaultUnitLimit} between 1 and 24`),
  ],
);
