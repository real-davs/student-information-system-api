import { index, snakeCase, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { users } from '../users/user.js';
import { sections } from './section.js';

// A post to a section's students.
export const classAnnouncements = snakeCase.table(
  'class_announcements',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    sectionId: text()
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    title: text().notNull(),
    body: text().notNull(),
    // The author, kept when the section's teacher changes.
    postedBy: text()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Null for a draft. A future time schedules the post.
    publishedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    deletedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true, precision: 3, mode: 'date' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('class_announcements_section_id_published_at_index').on(
      table.sectionId,
      table.publishedAt,
    ),
  ],
);
