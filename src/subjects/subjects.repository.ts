import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Subject } from './entities/subject.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { subjects } from '../database/schemas/catalog/subject.js';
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
import { validationException } from '../lib/validation-errors.js';
import { NO_UNITS_MESSAGE, toTenths, totalUnits } from './units.js';

type Row = typeof subjects.$inferSelect;

export const toSubject = ({
  id,
  departmentId,
  code,
  title,
  lectureUnits,
  laboratoryUnits,
  units,
  countsTowardLoad,
  deactivatedAt,
  deletedAt,
}: Row): Subject => ({
  id,
  departmentId,
  code,
  title,
  lectureUnits,
  laboratoryUnits,
  units,
  countsTowardLoad,
  deactivatedAt: deactivatedAt?.toISOString() ?? null,
  deletedAt: deletedAt?.toISOString() ?? null,
});

export type CreateSubjectInput = Pick<
  Subject,
  'code' | 'title' | 'lectureUnits' | 'laboratoryUnits'
> & {
  departmentId?: string | null | undefined;
  countsTowardLoad?: boolean | undefined;
};

export type UpdateSubjectInput = Patch<CreateSubjectInput> & { id: string };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'subjects_code_key')) {
    throw new ConflictException(duplicateMessage('A subject with this code'));
  }
  throw error;
};

/** The units as stored: each rounded to tenths, and their total. */
const unitsOf = (lectureUnits: number, laboratoryUnits: number) => {
  const units = totalUnits(lectureUnits, laboratoryUnits);
  if (units <= 0) {
    throw validationException([{ path: ['laboratoryUnits'], message: NO_UNITS_MESSAGE }]);
  }

  return {
    lectureUnits: toTenths(lectureUnits),
    laboratoryUnits: toTenths(laboratoryUnits),
    units,
  };
};

const byId = (id: string) => eq(subjects.id, id);

/** A live row, locked until the transaction ends. */
const findLive = async (tx: Transaction, id: string) => {
  const [row] = await tx
    .select()
    .from(subjects)
    .where(and(byId(id), notDeleted(subjects)))
    .for('update');
  return row;
};

/** The row, deleted or not, locked until the transaction ends. */
const findAny = (tx: Transaction, id: string) => lockRow(tx, subjects, id);

@Injectable()
export class SubjectsRepository {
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
      subject: { type: auditSubjectType.Subject, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toSubject(entry.old) }),
      ...(entry.attributes && { attributes: toSubject(entry.attributes) }),
    });
  }

  /** A department, when given, must exist and be active (`record-deactivated`). */
  async create({
    departmentId,
    code,
    title,
    lectureUnits,
    laboratoryUnits,
    countsTowardLoad,
  }: CreateSubjectInput): Promise<Subject> {
    try {
      return await this.database.transaction(async (tx) => {
        if (departmentId) await requireUsableDepartment(tx, departmentId);

        const row = defined(
          (
            await tx
              .insert(subjects)
              .values({
                departmentId: departmentId ?? null,
                code,
                title,
                ...unitsOf(lectureUnits, laboratoryUnits),
                countsTowardLoad,
              })
              .returning()
          )[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created subject',
          attributes: row,
        });

        return toSubject(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow): Promise<Page<Subject>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(subjects)
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(subjects).where(window.where),
    ]);

    return toPage(rows.map(toSubject), defined(totals[0]).total, window);
  }

  /** A soft-deleted subject is missing. */
  async findById(id: string): Promise<Subject | null> {
    const [row] = await this.database
      .select()
      .from(subjects)
      .where(and(byId(id), notDeleted(subjects)))
      .limit(1);

    return row ? toSubject(row) : null;
  }

  /**
   * Moving the subject into another department checks that one as on create;
   * `departmentId: null` makes it shared. Changing either units recomputes the total.
   */
  async update({
    id,
    departmentId,
    code,
    title,
    lectureUnits,
    laboratoryUnits,
    countsTowardLoad,
  }: UpdateSubjectInput): Promise<Subject | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, id);
        if (!current) return null;

        if (departmentId && departmentId !== current.departmentId) {
          await requireUsableDepartment(tx, departmentId);
        }

        const units =
          lectureUnits === undefined && laboratoryUnits === undefined
            ? {}
            : unitsOf(
                lectureUnits ?? current.lectureUnits,
                laboratoryUnits ?? current.laboratoryUnits,
              );
        const changes = { departmentId, code, title, countsTowardLoad, ...units };
        if (!hasChanges(changes)) return toSubject(current);

        const row = defined(
          (await tx.update(subjects).set(changes).where(byId(id)).returning())[0],
        );
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated subject',
          old: current,
          attributes: row,
        });

        return toSubject(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  async delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, id);
      if (!current || !(await softDelete(tx, subjects, id))) return false;

      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted subject',
        old: current,
        attributes: defined(await findAny(tx, id)),
      });
      return true;
    });
  }

  /** Restoring a live subject changes nothing, and logs nothing. */
  async restore(id: string): Promise<Subject | null> {
    return this.database.transaction(async (tx) => {
      const current = await findAny(tx, id);
      if (!current) return null;
      if (current.deletedAt === null) return toSubject(current);

      await restore(tx, subjects, id);
      const row = defined(await findAny(tx, id));
      await this.record(tx, id, {
        event: auditEvent.Restored,
        description: 'Restored subject',
        old: current,
        attributes: row,
      });

      return toSubject(row);
    });
  }

  /**
   * Removes a soft-deleted subject for good (`record-not-deleted` otherwise),
   * refused while anything references it. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findAny(tx, id);
      if (
        !current ||
        !(await forceDelete(tx, subjects, id, 'The subject is still in use and cannot be deleted.'))
      ) {
        return false;
      }

      await this.record(tx, id, {
        event: auditEvent.ForceDeleted,
        description: 'Deleted subject for good',
        old: current,
      });
      return true;
    });
  }

  deactivate(id: string): Promise<Subject | null> {
    return this.changeStatus(id, true);
  }

  activate(id: string): Promise<Subject | null> {
    return this.changeStatus(id, false);
  }

  /** Logs only a real change; deactivating twice keeps the first time. */
  private async changeStatus(id: string, deactivated: boolean): Promise<Subject | null> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, id);
      if (!current) return null;
      if ((current.deactivatedAt !== null) === deactivated) return toSubject(current);

      if (deactivated) await deactivate(tx, subjects, id);
      else await activate(tx, subjects, id);
      const row = defined(await findAny(tx, id));

      await this.record(tx, id, {
        event: deactivated ? auditEvent.Deactivated : auditEvent.Activated,
        description: deactivated ? 'Deactivated subject' : 'Activated subject',
        old: current,
        attributes: row,
      });

      return toSubject(row);
    });
  }
}
