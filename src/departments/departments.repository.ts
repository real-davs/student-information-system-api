import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Department } from './entities/department.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { departments } from '../database/schemas/catalog/department.js';
import { users } from '../database/schemas/users/user.js';
import {
  type CatalogRecords,
  changeStatus,
  deleteRecord,
  findLive,
  forceDeleteRecord,
  restoreRecord,
} from '../lib/catalog-lifecycle.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { duplicateMessage, notDeleted } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';
import { toDepartment, headOf } from './department.mapper.js';

type Row = typeof departments.$inferSelect;

export type CreateDepartmentInput = Pick<Department, 'code' | 'name'> & {
  officeLocation?: string | null | undefined;
};

export type UpdateDepartmentInput = Patch<CreateDepartmentInput> & { id: string };

/** A department and its logo's storage key, for the service, never a response. */
export type DepartmentWithLogo = { record: Department; logoKey: string | null };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'departments_code_key')) {
    throw new ConflictException(duplicateMessage('A department with this code'));
  }
  if (isUniqueViolation(error, 'departments_name_key')) {
    throw new ConflictException(duplicateMessage('A department with this name'));
  }
  throw error;
};

const byId = (id: string) => eq(departments.id, id);

@Injectable()
export class DepartmentsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /**
   * The audit entry carries the response shape, so the logo's storage key is
   * never logged: `hasLogo` shows the change.
   */
  private record(
    tx: Transaction,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description'> & { old?: Row; attributes?: Row },
  ) {
    return this.audit.record(tx, {
      subject: { type: auditSubjectType.Department, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toDepartment(entry.old) }),
      ...(entry.attributes && { attributes: toDepartment(entry.attributes) }),
    });
  }

  private readonly lifecycle: CatalogRecords<typeof departments> = {
    table: departments,
    noun: 'department',
    record: (tx, id, entry) => this.record(tx, id, entry),
  };

  async create({ code, name, officeLocation }: CreateDepartmentInput): Promise<Department> {
    try {
      return await this.database.transaction(async (tx) => {
        const row = defined(
          (await tx.insert(departments).values({ code, name, officeLocation }).returning())[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created department',
          attributes: row,
        });

        return toDepartment(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow<'head'>): Promise<Page<Department>> {
    const withHead = window.include.has('head');

    const [rows, totals] = await Promise.all([
      this.database
        .select({
          department: getColumns(departments),
          head: { id: users.id, name: users.name },
        })
        .from(departments)
        .leftJoin(users, eq(departments.headUserId, users.id))
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(departments).where(window.where),
    ]);

    return toPage(
      rows.map(({ department, head }) =>
        toDepartment(department, withHead ? headOf(head) : undefined),
      ),
      defined(totals[0]).total,
      window,
    );
  }

  /** With its head. A soft-deleted department is missing. */
  async findById(id: string): Promise<DepartmentWithLogo | null> {
    const [row] = await this.database
      .select({
        department: getColumns(departments),
        head: { id: users.id, name: users.name },
      })
      .from(departments)
      .leftJoin(users, eq(departments.headUserId, users.id))
      .where(and(byId(id), notDeleted(departments)))
      .limit(1);

    return row
      ? {
          record: toDepartment(row.department, headOf(row.head)),
          logoKey: row.department.logoPath,
        }
      : null;
  }

  async update({
    id,
    code,
    name,
    officeLocation,
  }: UpdateDepartmentInput): Promise<Department | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, departments, id);
        if (!current) return null;

        const changes = { code, name, officeLocation };
        if (!hasChanges(changes)) return toDepartment(current);

        const row = defined(
          (await tx.update(departments).set(changes).where(byId(id)).returning())[0],
        );
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated department',
          old: current,
          attributes: row,
        });

        return toDepartment(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  delete(id: string): Promise<boolean> {
    return this.database.transaction((tx) => deleteRecord(tx, this.lifecycle, id));
  }

  /** Restoring a live department changes nothing, and logs nothing. */
  async restore(id: string): Promise<Department | null> {
    const row = await this.database.transaction((tx) => restoreRecord(tx, this.lifecycle, id));
    return row ? toDepartment(row) : null;
  }

  /**
   * Removes a soft-deleted department for good (`record-not-deleted` otherwise),
   * refused while anything references it. Returns the logo's storage key, for
   * the caller to remove after the commit; `undefined` when missing.
   */
  async forceDelete(id: string): Promise<{ logoKey: string | null } | undefined> {
    const row = await this.database.transaction((tx) => forceDeleteRecord(tx, this.lifecycle, id));
    return row && { logoKey: row.logoPath };
  }

  deactivate(id: string): Promise<Department | null> {
    return this.changeStatus(id, true);
  }

  activate(id: string): Promise<Department | null> {
    return this.changeStatus(id, false);
  }

  /**
   * Points the department at a new logo. Returns the old key, for the caller to
   * remove after the commit; `null` when the department is missing.
   */
  async replaceLogo(
    id: string,
    logoKey: string,
  ): Promise<{ record: Department; oldLogoKey: string | null } | null> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, departments, id);
      if (!current) return null;

      const row = defined(
        (await tx.update(departments).set({ logoPath: logoKey }).where(byId(id)).returning())[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Department, id },
        event: auditEvent.Updated,
        // `hasLogo` may not change, so the description says what happened.
        description:
          current.logoPath === null ? 'Added department logo' : 'Replaced department logo',
        old: { logo: current.logoPath === null ? null : 'previous' },
        attributes: { logo: 'new' },
      });

      return { record: toDepartment(row), oldLogoKey: current.logoPath };
    });
  }

  private async changeStatus(id: string, deactivated: boolean): Promise<Department | null> {
    const row = await this.database.transaction((tx) =>
      changeStatus(tx, this.lifecycle, id, deactivated),
    );
    return row ? toDepartment(row) : null;
  }
}
