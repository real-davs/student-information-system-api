import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, eq, getColumns, inArray } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Section, SectionSchedule } from './entities/section.entity.js';
import type { SectionInclude } from './sections.list.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { subjects } from '../database/schemas/catalog/subject.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { terms } from '../database/schemas/catalog/term.js';
import { sectionSchedules } from '../database/schemas/sections/section-schedule.js';
import { sections } from '../database/schemas/sections/section.js';
import { users } from '../database/schemas/users/user.js';
import {
  type CatalogRecords,
  deleteRecord,
  findLive,
  forceDeleteRecord,
  restoreRecord,
} from '../lib/catalog-lifecycle.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { duplicateMessage, lockRow, notDeleted } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';
import { requireUsableSubject } from '../subjects/subject-reference.js';
import { toSubject } from '../subjects/subject.mapper.js';
import { requireUsableTeacher } from '../teachers/teacher-reference.js';
import { toTeacher } from '../teachers/teacher.mapper.js';
import { requireTerm } from '../terms/term-reference.js';
import { toTerm } from '../terms/term.mapper.js';
import { toSection, toSectionSchedule } from './section.mapper.js';

export type CreateSectionInput = Pick<Section, 'termId' | 'subjectId' | 'code' | 'capacity'> & {
  teacherId?: string | null | undefined;
  schedules: SectionSchedule[];
};

export type UpdateSectionInput = Patch<Pick<Section, 'code' | 'capacity' | 'schedules'>> & {
  id: string;
};

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'sections_term_id_subject_id_code_key')) {
    throw new ConflictException(
      duplicateMessage('A section of this subject and term with this code'),
    );
  }
  throw error;
};

const byId = (id: string) => eq(sections.id, id);

/** Each section's meetings, by day, then start time. */
export const schedulesBySection = async (
  database: Database | Transaction,
  ids: string[],
): Promise<Map<string, SectionSchedule[]>> => {
  const bySection = new Map<string, SectionSchedule[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return bySection;

  const rows = await database
    .select()
    .from(sectionSchedules)
    .where(inArray(sectionSchedules.sectionId, ids))
    .orderBy(
      asc(sectionSchedules.dayOfWeek),
      asc(sectionSchedules.startsAt),
      // So equal meetings always come in the same order.
      asc(sectionSchedules.endsAt),
      asc(sectionSchedules.room),
    );
  for (const row of rows) bySection.get(row.sectionId)?.push(toSectionSchedule(row));
  return bySection;
};

const schedulesOf = async (tx: Transaction, id: string) =>
  defined((await schedulesBySection(tx, [id])).get(id));

const insertSchedules = (tx: Transaction, sectionId: string, schedules: SectionSchedule[]) =>
  tx.insert(sectionSchedules).values(
    schedules.map(({ dayOfWeek, startsAt, endsAt, room }) => ({
      sectionId,
      dayOfWeek,
      startsAt,
      endsAt,
      room,
    })),
  );

@Injectable()
export class SectionsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private record(
    tx: Transaction,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description'> & { old?: Section; attributes?: Section },
  ) {
    return this.audit.record(tx, { subject: { type: auditSubjectType.Section, id }, ...entry });
  }

  /** `schedules` are the section's meetings, which these writes don't change. */
  private lifecycle(schedules: SectionSchedule[]): CatalogRecords<typeof sections> {
    return {
      table: sections,
      noun: 'section',
      record: (tx, id, { event, description, old, attributes }) =>
        this.record(tx, id, {
          event,
          description,
          ...(old && { old: toSection(old, schedules) }),
          ...(attributes && { attributes: toSection(attributes, schedules) }),
        }),
    };
  }

  /**
   * The term must exist. The subject, and the teacher when given, must be active
   * (`record-deactivated`).
   */
  async create({
    termId,
    subjectId,
    teacherId,
    code,
    capacity,
    schedules,
  }: CreateSectionInput): Promise<Section> {
    try {
      return await this.database.transaction(async (tx) => {
        await requireTerm(tx, termId);
        await requireUsableSubject(tx, subjectId);
        if (teacherId) await requireUsableTeacher(tx, teacherId);

        const row = defined(
          (
            await tx
              .insert(sections)
              .values({ termId, subjectId, teacherId: teacherId ?? null, code, capacity })
              .returning()
          )[0],
        );
        await insertSchedules(tx, row.id, schedules);

        const section = toSection(row, await schedulesOf(tx, row.id));
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created section',
          attributes: section,
        });
        return section;
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  private select() {
    return this.database
      .select({
        section: getColumns(sections),
        term: getColumns(terms),
        subject: getColumns(subjects),
        teacher: getColumns(teachers),
        account: { name: users.name, email: users.email, deactivatedAt: users.deactivatedAt },
      })
      .from(sections)
      .innerJoin(terms, eq(sections.termId, terms.id))
      .innerJoin(subjects, eq(sections.subjectId, subjects.id))
      .leftJoin(teachers, eq(sections.teacherId, teachers.id))
      .leftJoin(users, eq(teachers.userId, users.id));
  }

  /** A soft-deleted subject or teacher is left out, as other includes do. */
  private map(
    {
      section,
      term,
      subject,
      teacher,
      account,
    }: Awaited<ReturnType<SectionsRepository['select']>>[number],
    schedules: SectionSchedule[],
    include: ReadonlySet<SectionInclude>,
  ): Section {
    return toSection(section, schedules, {
      ...(include.has('term') && { term: toTerm(term) }),
      ...(include.has('subject') && subject.deletedAt === null && { subject: toSubject(subject) }),
      ...(include.has('teacher') &&
        teacher?.deletedAt === null &&
        account && { teacher: toTeacher(teacher, account) }),
    });
  }

  async findAll(window: ListWindow<SectionInclude>): Promise<Page<Section>> {
    const [rows, totals] = await Promise.all([
      this.select()
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(sections).where(window.where),
    ]);
    const schedules = await schedulesBySection(
      this.database,
      rows.map(({ section }) => section.id),
    );

    return toPage(
      rows.map((row) => this.map(row, schedules.get(row.section.id) ?? [], window.include)),
      defined(totals[0]).total,
      window,
    );
  }

  /** A soft-deleted section is missing. */
  async findById(
    id: string,
    include: ReadonlySet<SectionInclude> = new Set(),
  ): Promise<Section | null> {
    const [row] = await this.select()
      .where(and(byId(id), notDeleted(sections)))
      .limit(1);
    if (!row) return null;

    const schedules = await schedulesBySection(this.database, [id]);
    return this.map(row, schedules.get(id) ?? [], include);
  }

  /** `schedules`, when given, replace every meeting. */
  async update({ id, code, capacity, schedules }: UpdateSectionInput): Promise<Section | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, sections, id);
        if (!current) return null;
        const old = toSection(current, await schedulesOf(tx, id));

        const changes = { code, capacity };
        const row = hasChanges(changes)
          ? defined((await tx.update(sections).set(changes).where(byId(id)).returning())[0])
          : current;
        if (schedules) {
          await tx.delete(sectionSchedules).where(eq(sectionSchedules.sectionId, id));
          await insertSchedules(tx, id, schedules);
        }

        const section = toSection(row, schedules ? await schedulesOf(tx, id) : old.schedules);
        // Writes no entry when nothing changed.
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated section',
          old,
          attributes: section,
        });
        return section;
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /**
   * Null clears the teacher. A new one must be active (`record-deactivated`).
   * Assigning the teacher it already has changes nothing, and logs nothing.
   */
  assignTeacher(id: string, teacherId: string | null): Promise<Section | null> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, sections, id);
      if (!current) return null;
      const schedules = await schedulesOf(tx, id);
      if (current.teacherId === teacherId) return toSection(current, schedules);

      if (teacherId !== null) await requireUsableTeacher(tx, teacherId);

      const row = defined(
        (await tx.update(sections).set({ teacherId }).where(byId(id)).returning())[0],
      );
      const section = toSection(row, schedules);
      await this.record(tx, id, {
        event: auditEvent.TeacherAssigned,
        description: teacherId === null ? 'Cleared section teacher' : 'Assigned section teacher',
        old: toSection(current, schedules),
        attributes: section,
      });
      return section;
    });
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      await lockRow(tx, sections, id);
      return deleteRecord(tx, this.lifecycle(await schedulesOf(tx, id)), id);
    });
  }

  /** Restoring a live section changes nothing, and logs nothing. */
  restore(id: string): Promise<Section | null> {
    return this.database.transaction(async (tx) => {
      await lockRow(tx, sections, id);
      const schedules = await schedulesOf(tx, id);
      const row = await restoreRecord(tx, this.lifecycle(schedules), id);
      return row ? toSection(row, schedules) : null;
    });
  }

  /**
   * Removes a soft-deleted section for good, with its meetings
   * (`record-not-deleted` otherwise), refused while anything else references it.
   * Returns whether it existed.
   */
  forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      await lockRow(tx, sections, id);
      // Read first: the meetings go with the section, and the entry keeps them.
      const schedules = await schedulesOf(tx, id);
      return (await forceDeleteRecord(tx, this.lifecycle(schedules), id)) !== undefined;
    });
  }
}
