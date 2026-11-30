import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, isNull, type SQL } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Course } from './entities/course.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { courses } from '../database/schemas/catalog/course.js';
import { requireUsableDepartment } from '../departments/department-reference.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import {
  activate,
  deactivate,
  duplicateMessage,
  forceDelete,
  lockRow,
  notDeleted,
  restore,
  softDelete,
} from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';

type Row = typeof courses.$inferSelect;

export const toCourse = ({
  id,
  departmentId,
  code,
  name,
  deactivatedAt,
  deletedAt,
}: Row): Course => ({
  id,
  departmentId,
  code,
  name,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});

export type CreateCourseInput = Pick<Course, 'departmentId' | 'code' | 'name'>;

export type UpdateCourseInput = Patch<CreateCourseInput> & { id: string };

/** Applicants see active courses only: a deactivated one is missing to them. */
export type CourseVisibility = { activeOnly: boolean };

const everyCourse: CourseVisibility = { activeOnly: false };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'courses_code_key')) {
    throw new ConflictException(duplicateMessage('A course with this code'));
  }
  throw error;
};

const byId = (id: string) => eq(courses.id, id);

const visible = ({ activeOnly }: CourseVisibility): SQL | undefined =>
  activeOnly ? isNull(courses.deactivatedAt) : undefined;

/** A live row, locked until the transaction ends. */
const findLive = async (tx: Transaction, id: string) => {
  const [row] = await tx
    .select()
    .from(courses)
    .where(and(byId(id), notDeleted(courses)))
    .for('update');
  return row;
};

/** The row, deleted or not, locked until the transaction ends. */
const findAny = (tx: Transaction, id: string) => lockRow(tx, courses, id);

@Injectable()
export class CoursesRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private record(
    tx: Transaction,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description'> & { old?: Row; attributes?: Row },
  ) {
    return this.audit.record(tx, {
      subject: { type: auditSubjectType.Course, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toCourse(entry.old) }),
      ...(entry.attributes && { attributes: toCourse(entry.attributes) }),
    });
  }

  /** The department must exist and be active (`record-deactivated`). */
  async create({ departmentId, code, name }: CreateCourseInput): Promise<Course> {
    try {
      return await this.database.transaction(async (tx) => {
        await requireUsableDepartment(tx, departmentId);

        const row = defined(
          (await tx.insert(courses).values({ departmentId, code, name }).returning())[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created course',
          attributes: row,
        });

        return toCourse(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow, visibility = everyCourse): Promise<Page<Course>> {
    const where = and(window.where, visible(visibility));

    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(courses)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(courses).where(where),
    ]);

    return toPage(rows.map(toCourse), defined(totals[0]).total, window);
  }

  /** A soft-deleted course is missing. */
  async findById(id: string, visibility = everyCourse): Promise<Course | null> {
    const [row] = await this.database
      .select()
      .from(courses)
      .where(and(byId(id), notDeleted(courses), visible(visibility)))
      .limit(1);

    return row ? toCourse(row) : null;
  }

  /** Moving the course into another department checks that one as on create. */
  async update({ id, departmentId, code, name }: UpdateCourseInput): Promise<Course | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, id);
        if (!current) return null;

        if (departmentId !== undefined && departmentId !== current.departmentId) {
          await requireUsableDepartment(tx, departmentId);
        }

        const changes = { departmentId, code, name };
        if (!hasChanges(changes)) return toCourse(current);

        const row = defined((await tx.update(courses).set(changes).where(byId(id)).returning())[0]);
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated course',
          old: current,
          attributes: row,
        });

        return toCourse(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  async delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, id);
      if (!current || !(await softDelete(tx, courses, id))) return false;

      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted course',
        old: current,
        attributes: defined(await findAny(tx, id)),
      });
      return true;
    });
  }

  /** Restoring a live course changes nothing, and logs nothing. */
  async restore(id: string): Promise<Course | null> {
    return this.database.transaction(async (tx) => {
      const current = await findAny(tx, id);
      if (!current) return null;
      if (current.deletedAt === null) return toCourse(current);

      await restore(tx, courses, id);
      const row = defined(await findAny(tx, id));
      await this.record(tx, id, {
        event: auditEvent.Restored,
        description: 'Restored course',
        old: current,
        attributes: row,
      });

      return toCourse(row);
    });
  }

  /**
   * Removes a soft-deleted course for good (`record-not-deleted` otherwise),
   * refused while anything references it. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findAny(tx, id);
      if (
        !current ||
        !(await forceDelete(tx, courses, id, 'The course is still in use and cannot be deleted.'))
      ) {
        return false;
      }

      await this.record(tx, id, {
        event: auditEvent.ForceDeleted,
        description: 'Deleted course for good',
        old: current,
      });
      return true;
    });
  }

  deactivate(id: string): Promise<Course | null> {
    return this.changeStatus(id, true);
  }

  activate(id: string): Promise<Course | null> {
    return this.changeStatus(id, false);
  }

  /** Logs only a real change; deactivating twice keeps the first time. */
  private async changeStatus(id: string, deactivated: boolean): Promise<Course | null> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, id);
      if (!current) return null;
      if ((current.deactivatedAt !== null) === deactivated) return toCourse(current);

      if (deactivated) await deactivate(tx, courses, id);
      else await activate(tx, courses, id);
      const row = defined(await findAny(tx, id));

      await this.record(tx, id, {
        event: deactivated ? auditEvent.Deactivated : auditEvent.Activated,
        description: deactivated ? 'Deactivated course' : 'Activated course',
        old: current,
        attributes: row,
      });

      return toCourse(row);
    });
  }
}
