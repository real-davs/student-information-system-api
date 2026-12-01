import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { DepartmentTreeNode } from './entities/department-tree.entity.js';
import type { Department } from './entities/department.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { departments } from '../database/schemas/catalog/department.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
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
import { ruleCode } from '../lib/enums/rule-code.js';
import { teacherPosition } from '../lib/enums/teacher-position.js';
import { duplicateMessage, notDeleted } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';
import { buildDepartmentTree } from './department-tree.js';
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

  /**
   * Makes a teacher of this department its head (`head-not-in-department`
   * otherwise): their position becomes `department-head`, and the previous
   * head's is cleared. Assigning the current head changes nothing, and logs
   * nothing. `null` when the department is missing.
   */
  async assignHead(id: string, headUserId: string): Promise<Department | null> {
    const changed = await this.database.transaction(async (tx) => {
      const current = await findLive(tx, departments, id);
      if (!current) return null;

      const [head] = await tx
        .select()
        .from(teachers)
        .where(
          and(eq(teachers.userId, headUserId), eq(teachers.departmentId, id), notDeleted(teachers)),
        )
        .for('update');
      if (!head) {
        throw new RuleViolation(
          ruleCode.HeadNotInDepartment,
          'The head must be a teacher in this department.',
        );
      }
      if (current.headUserId === headUserId) return true;

      // At most one: only assign-head sets the position, and it clears the last head's.
      const [previous] = await tx
        .update(teachers)
        .set({ position: null })
        .where(
          and(eq(teachers.departmentId, id), eq(teachers.position, teacherPosition.DepartmentHead)),
        )
        .returning({ id: teachers.id });
      await tx
        .update(teachers)
        .set({ position: teacherPosition.DepartmentHead })
        .where(eq(teachers.id, head.id));
      const row = defined(
        (await tx.update(departments).set({ headUserId }).where(byId(id)).returning())[0],
      );

      await this.record(tx, id, {
        event: auditEvent.HeadAssigned,
        description: 'Assigned department head',
        old: current,
        attributes: row,
      });
      if (previous) {
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Teacher, id: previous.id },
          event: auditEvent.Updated,
          description: 'No longer department head',
          old: { position: teacherPosition.DepartmentHead },
          attributes: { position: null },
        });
      }
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Teacher, id: head.id },
        event: auditEvent.Updated,
        description: 'Made department head',
        old: { position: head.position },
        attributes: { position: teacherPosition.DepartmentHead },
      });
      return true;
    });

    return changed ? defined(await this.findById(id)).record : null;
  }

  /**
   * Live departments by code, each with its live teachers grouped by position,
   * by last name then first name.
   */
  async tree(): Promise<DepartmentTreeNode[]> {
    const [rows, members] = await Promise.all([
      this.database
        .select({ id: departments.id, code: departments.code, name: departments.name })
        .from(departments)
        .where(notDeleted(departments))
        .orderBy(asc(departments.code)),
      this.database
        .select({
          id: teachers.id,
          userId: teachers.userId,
          name: users.name,
          employeeNumber: teachers.employeeNumber,
          departmentId: teachers.departmentId,
          position: teachers.position,
        })
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(notDeleted(teachers))
        .orderBy(asc(teachers.lastName), asc(teachers.firstName), asc(teachers.id)),
    ]);

    return buildDepartmentTree(rows, members);
  }

  private async changeStatus(id: string, deactivated: boolean): Promise<Department | null> {
    const row = await this.database.transaction((tx) =>
      changeStatus(tx, this.lifecycle, id, deactivated),
    );
    return row ? toDepartment(row) : null;
  }
}
