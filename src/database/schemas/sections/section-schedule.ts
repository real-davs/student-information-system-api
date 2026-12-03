import { sql } from 'drizzle-orm';
import { check, index, pgEnum, snakeCase, text, time } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { dayOfWeek } from '../../../lib/enums/day-of-week.js';
import { sections } from './section.js';

export const dayOfWeekEnum = pgEnum('day_of_week', dayOfWeek);

// A section's weekly meetings, replaced together: no row is ever updated.
export const sectionSchedules = snakeCase.table(
  'section_schedules',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    sectionId: text()
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),
    dayOfWeek: dayOfWeekEnum().notNull(),
    // Local times. PostgreSQL returns them as HH:mm:ss.
    startsAt: time().notNull(),
    endsAt: time().notNull(),
    room: text().notNull(),
  },
  (table) => [
    index('section_schedules_section_id_index').on(table.sectionId),
    check('section_schedules_times_check', sql`${table.endsAt} > ${table.startsAt}`),
  ],
);
