import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Teacher } from './entities/teacher.entity.js';
import { AuditService } from '../audit-log/audit.service.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { users } from '../database/schemas/users/user.js';
import { requireUsableDepartment } from '../departments/department-reference.js';
import { findLive } from '../lib/catalog-lifecycle.js';
import { auditEvent, type AuditEventEnum } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { role } from '../lib/enums/role.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { teacherPosition, type TeacherPositionEnum } from '../lib/enums/teacher-position.js';
import {
  duplicateMessage,
  forceDelete,
  lockRow,
  notDeleted,
  restore,
  softDelete,
} from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import {
  defined,
  fullName,
  hasChanges,
  isUniqueViolation,
  type NameParts,
  type Patch,
  rejectDuplicateEmail,
} from '../lib/utils.js';
import {
  changeUserStatus,
  insertUser,
  type StatusChange,
  updateUser,
} from '../users/users.repository.js';
import { clearHeadship } from './headship.js';
import { type TeacherAccount, type TeacherRow, toTeacher } from './teacher.mapper.js';

export type CreateTeacherInput = NameParts & {
  email: string;
  departmentId: string;
  employeeNumber: string;
  position?: TeacherPositionEnum | null | undefined;
};

export type UpdateTeacherInput = Patch<CreateTeacherInput> & { id: string };

/** What a soft delete did: the teacher, and whether the account was deactivated by it. */
export type TeacherRemoval = { teacher: Teacher; account: StatusChange };

const account = { name: users.name, email: users.email, deactivatedAt: users.deactivatedAt };

/** The employee number is checked first: `rejectDuplicateEmail` takes any unique violation. */
const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'teachers_employee_number_key')) {
    throw new ConflictException(duplicateMessage('A teacher with this employee number'));
  }
  return rejectDuplicateEmail(error);
};

const refuseHead = (position: TeacherPositionEnum | null | undefined) => {
  if (position === teacherPosition.DepartmentHead) {
    throw new RuleViolation(
      ruleCode.UseAssignHead,
      "A department's head is set through the department's assign-head.",
    );
  }
};

const byId = (id: string) => eq(teachers.id, id);

@Injectable()
export class TeachersRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /** Teacher entries log the teacher's own columns; the account logs its own changes. */
  private record(
    tx: Transaction,
    id: string,
    entry: {
      event: AuditEventEnum;
      description: string;
      old?: TeacherRow;
      attributes?: TeacherRow;
    },
  ) {
    return this.audit.record(tx, {
      subject: { type: auditSubjectType.Teacher, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: entry.old }),
      ...(entry.attributes && { attributes: entry.attributes }),
    });
  }

  private async accountOf(tx: Transaction, userId: string): Promise<TeacherAccount> {
    return defined((await tx.select(account).from(users).where(eq(users.id, userId)))[0]);
  }

  /**
   * Creates the account (teacher role, no password) and the teacher together.
   * The department must exist and be active (`record-deactivated`).
   */
  async create(input: CreateTeacherInput): Promise<Teacher> {
    const { email, departmentId, employeeNumber, position = null, ...nameParts } = input;
    refuseHead(position);

    try {
      return await this.database.transaction(async (tx) => {
        await requireUsableDepartment(tx, departmentId);

        const user = await insertUser(tx, this.audit, {
          name: fullName(nameParts),
          email,
          passwordHash: null,
          roles: [role.Teacher],
        });
        const row = defined(
          (
            await tx
              .insert(teachers)
              .values({
                userId: user.id,
                firstName: nameParts.firstName,
                middleName: nameParts.middleName ?? null,
                lastName: nameParts.lastName,
                suffix: nameParts.suffix ?? null,
                departmentId,
                employeeNumber,
                position,
              })
              .returning()
          )[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created teacher',
          attributes: row,
        });

        return toTeacher(row, await this.accountOf(tx, user.id));
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow): Promise<Page<Teacher>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select({ teacher: getColumns(teachers), account })
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database
        .select({ total: count() })
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(window.where),
    ]);

    return toPage(
      rows.map((row) => toTeacher(row.teacher, row.account)),
      defined(totals[0]).total,
      window,
    );
  }

  /** A soft-deleted teacher is missing. */
  findById(id: string): Promise<Teacher | null> {
    return this.findOne(byId(id));
  }

  /** The caller's own record, for `GET /teachers/me`. */
  findByUserId(userId: string): Promise<Teacher | null> {
    return this.findOne(eq(teachers.userId, userId));
  }

  /**
   * Teacher fields and the account's name and email, together. A head moved to
   * another department, or given another position, stops being head.
   */
  async update({
    id,
    email,
    departmentId,
    employeeNumber,
    position,
    ...nameParts
  }: UpdateTeacherInput): Promise<Teacher | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, teachers, id);
        if (!current) return null;

        const moves = departmentId !== undefined && departmentId !== current.departmentId;
        const wasHead = current.position === teacherPosition.DepartmentHead;
        if (position === teacherPosition.DepartmentHead && (!wasHead || moves)) {
          refuseHead(position);
        }
        if (moves) await requireUsableDepartment(tx, departmentId);

        // A head who moves keeps no position in the new department unless one is given.
        const nextPosition = position === undefined && wasHead && moves ? null : position;
        if (wasHead && nextPosition !== undefined && nextPosition !== current.position) {
          await clearHeadship(tx, this.audit, current);
        }

        const merged: NameParts = {
          firstName: nameParts.firstName ?? current.firstName,
          middleName:
            nameParts.middleName === undefined ? current.middleName : nameParts.middleName,
          lastName: nameParts.lastName ?? current.lastName,
          suffix: nameParts.suffix === undefined ? current.suffix : nameParts.suffix,
        };
        const name = fullName(merged);
        const userRow = await updateUser(tx, this.audit, {
          id: current.userId,
          name,
          email,
        });

        const changes = {
          firstName: nameParts.firstName,
          // Sent as null clears it; left out keeps it.
          middleName: nameParts.middleName,
          lastName: nameParts.lastName,
          suffix: nameParts.suffix,
          departmentId,
          employeeNumber,
          position: nextPosition,
        };
        let row = current;
        if (hasChanges(changes)) {
          row = defined((await tx.update(teachers).set(changes).where(byId(id)).returning())[0]);
          await this.record(tx, id, {
            event: auditEvent.Updated,
            description: 'Updated teacher',
            old: current,
            attributes: row,
          });
        }

        return toTeacher(row, defined(userRow));
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /**
   * Soft delete. A head stops being head, and the account is deactivated if it
   * was active. `null` when missing or already deleted.
   */
  async delete(id: string): Promise<TeacherRemoval | null> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, teachers, id);
      if (!current || !(await softDelete(tx, teachers, id))) return null;

      await clearHeadship(tx, this.audit, current);
      if (current.position === teacherPosition.DepartmentHead) {
        await tx.update(teachers).set({ position: null }).where(byId(id));
      }
      const row = defined(await lockRow(tx, teachers, id));
      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted teacher',
        old: current,
        attributes: row,
      });

      const change = defined(await changeUserStatus(tx, this.audit, current.userId, true));
      return { teacher: toTeacher(row, await this.accountOf(tx, row.userId)), account: change };
    });
  }

  /**
   * Restoring a live teacher changes nothing, and logs nothing. The account
   * stays deactivated until someone activates the teacher.
   */
  async restore(id: string): Promise<Teacher | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, teachers, id);
      if (!current) return null;

      if (current.deletedAt !== null) {
        await restore(tx, teachers, id);
        const row = defined(await lockRow(tx, teachers, id));
        await this.record(tx, id, {
          event: auditEvent.Restored,
          description: 'Restored teacher',
          old: current,
          attributes: row,
        });
        return toTeacher(row, await this.accountOf(tx, row.userId));
      }

      return toTeacher(current, await this.accountOf(tx, current.userId));
    });
  }

  /**
   * Removes a soft-deleted teacher for good (`record-not-deleted` otherwise),
   * refused while anything references it. The account stays: accounts are never
   * deleted. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, teachers, id);
      if (
        !current ||
        !(await forceDelete(tx, teachers, id, 'The teacher is still in use and cannot be deleted.'))
      ) {
        return false;
      }

      await this.record(tx, id, {
        event: auditEvent.ForceDeleted,
        description: 'Deleted teacher for good',
        old: current,
      });
      return true;
    });
  }

  private async findOne(where: ReturnType<typeof eq>): Promise<Teacher | null> {
    const [row] = await this.database
      .select({ teacher: getColumns(teachers), account })
      .from(teachers)
      .innerJoin(users, eq(teachers.userId, users.id))
      .where(and(where, notDeleted(teachers)))
      .limit(1);

    return row ? toTeacher(row.teacher, row.account) : null;
  }
}
