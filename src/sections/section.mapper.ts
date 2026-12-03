import type { sectionSchedules } from '../database/schemas/sections/section-schedule.js';
import type { sections } from '../database/schemas/sections/section.js';
import type { Subject } from '../subjects/entities/subject.entity.js';
import type { Teacher } from '../teachers/entities/teacher.entity.js';
import type { Term } from '../terms/entities/term.entity.js';
import type { Section, SectionSchedule } from './entities/section.entity.js';

export type SectionRow = typeof sections.$inferSelect;

/** PostgreSQL's `HH:mm:ss` as `HH:mm`. */
const toMinutes = (time: string) => time.slice(0, 5);

export const toSectionSchedule = ({
  dayOfWeek,
  startsAt,
  endsAt,
  room,
}: typeof sectionSchedules.$inferSelect): SectionSchedule => ({
  dayOfWeek,
  startsAt: toMinutes(startsAt),
  endsAt: toMinutes(endsAt),
  room,
});

/** The response shape. The related records are added only when loaded. */
export const toSection = (
  { id, termId, subjectId, teacherId, code, capacity, gradesSubmittedAt, deletedAt }: SectionRow,
  schedules: SectionSchedule[],
  related: { term?: Term; subject?: Subject; teacher?: Teacher } = {},
): Section => ({
  id,
  termId,
  subjectId,
  teacherId,
  code,
  capacity,
  gradesSubmittedAt: gradesSubmittedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
  schedules,
  ...related,
});
