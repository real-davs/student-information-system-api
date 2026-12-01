import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns, inArray, ne } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { RoleEnum } from '../lib/enums/role.js';
import type { Guarded } from '../lib/record-access.js';
import type { ApplicantListItem } from './applicants.list.js';
import type { Applicant } from './entities/applicant.entity.js';
import { AuditService } from '../audit-log/audit.service.js';
import { applicants } from '../database/schemas/applicants/applicant.js';
import { applications } from '../database/schemas/applications/application.js';
import { userRoles } from '../database/schemas/users/user-roles.js';
import { users } from '../database/schemas/users/user.js';
import { findLive } from '../lib/catalog-lifecycle.js';
import { applicationStatus } from '../lib/enums/application-status.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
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
  type Patch,
  hasChanges,
  isUniqueViolation,
  normalizeEmail,
} from '../lib/utils.js';
import { toUser } from '../users/user.mapper.js';
import { toApplicant } from './applicant.mapper.js';

type CreateApplicantInput = Omit<Applicant, 'id' | 'createdAt' | 'deletedAt'>;

type UpdateApplicantInput = Patch<Omit<CreateApplicantInput, 'userId'>> & {
  id: string;
};

/** `requireOpen` refuses the write once an application has left draft. */
type WriteOptions = { requireOpen: boolean };

const isLocked = async (tx: Database | Transaction, applicantId: string): Promise<boolean> => {
  const rows = await tx
    .select({ id: applications.id })
    .from(applications)
    .where(
      and(
        eq(applications.applicantId, applicantId),
        ne(applications.status, applicationStatus.Draft),
      ),
    )
    .limit(1);

  return rows.length > 0;
};

/**
 * Call with the applicant's row locked (`lockRow`): submitting an application
 * locks it too, so a submit and a profile edit can't both pass their checks.
 */
const requireUnlocked = async (tx: Transaction, applicantId: string) => {
  if (await isLocked(tx, applicantId)) {
    throw new RuleViolation(
      ruleCode.ProfileLocked,
      'The profile is locked: an application has been submitted.',
    );
  }
};

/** Both the email and the owner are unique, so say which one clashed. */
const rejectDuplicateApplicant = (error: unknown): never => {
  if (isUniqueViolation(error, 'applicants_user_id_key')) {
    throw new ConflictException(duplicateMessage('Your applicant profile'));
  }
  if (isUniqueViolation(error)) {
    throw new ConflictException(duplicateMessage('An applicant with this email'));
  }
  throw error;
};

@Injectable()
export class ApplicantsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  /** One page, of only `ownerId`'s profile when given. */
  async findAll(window: ListWindow<'user'>, ownerId?: string): Promise<Page<ApplicantListItem>> {
    const where = and(ownerId ? eq(applicants.userId, ownerId) : undefined, window.where);
    const [rows, totals] = await Promise.all([
      this.database
        .select({ applicant: getColumns(applicants), user: getColumns(users) })
        .from(applicants)
        .innerJoin(users, eq(applicants.userId, users.id))
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(applicants).where(where),
    ]);

    const roles = window.include.has('user')
      ? await this.rolesOf(rows.map((row) => row.user.id))
      : new Map<string, RoleEnum[]>();

    return toPage(
      rows.map((row) => ({
        ...toApplicant(row.applicant),
        ...(window.include.has('user') && {
          user: toUser(row.user, roles.get(row.user.id) ?? []),
        }),
      })),
      defined(totals[0]).total,
      window,
    );
  }

  private async rolesOf(userIds: string[]): Promise<Map<string, RoleEnum[]>> {
    const held = new Map<string, RoleEnum[]>();
    if (userIds.length === 0) return held;

    const rows = await this.database
      .select()
      .from(userRoles)
      .where(inArray(userRoles.userId, userIds));
    for (const { userId, role } of rows) {
      held.set(userId, [...(held.get(userId) ?? []), role]);
    }
    return held;
  }

  async create({
    userId,
    firstName,
    middleName,
    lastName,
    suffix,
    gender,
    birthDate,
    civilStatus,
    email,
    contactNumber,
  }: CreateApplicantInput): Promise<Applicant> {
    const normalized = normalizeEmail(email);

    try {
      return await this.database.transaction(async (tx) => {
        const rows = await tx
          .insert(applicants)
          .values({
            userId,
            firstName,
            middleName,
            lastName,
            suffix,
            gender,
            birthDate,
            civilStatus,
            email: normalized,
            contactNumber,
          })
          .returning();
        const row = defined(rows[0]);
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Applicant, id: row.id },
          event: auditEvent.Created,
          description: 'Created applicant profile',
          attributes: row,
        });

        return toApplicant(row);
      });
    } catch (error) {
      return rejectDuplicateApplicant(error);
    }
  }

  async findById(id: string): Promise<Guarded<Applicant> | null> {
    const [row] = await this.database
      .select()
      .from(applicants)
      .where(and(eq(applicants.id, id), notDeleted(applicants)))
      .limit(1);

    return row
      ? {
          record: toApplicant(row),
          access: { ownerId: row.userId, open: !(await isLocked(this.database, id)) },
        }
      : null;
  }

  async update(
    {
      id,
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email,
      contactNumber,
    }: UpdateApplicantInput,
    { requireOpen }: WriteOptions,
  ): Promise<Applicant | null> {
    const normalized = email ? normalizeEmail(email) : undefined;

    const changes = {
      firstName,
      middleName,
      lastName,
      suffix,
      gender,
      birthDate,
      civilStatus,
      email: normalized,
      contactNumber,
    };

    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, applicants, id);
        if (!current) return null;
        if (requireOpen) await requireUnlocked(tx, id);
        if (!hasChanges(changes)) return toApplicant(current);

        const rows = await tx
          .update(applicants)
          .set(changes)
          .where(eq(applicants.id, id))
          .returning();
        const row = defined(rows[0]);
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Applicant, id },
          event: auditEvent.Updated,
          description: 'Updated applicant profile',
          old: current,
          attributes: row,
        });

        return toApplicant(row);
      });
    } catch (error) {
      return rejectDuplicateApplicant(error);
    }
  }

  /** Soft delete. `false` when missing or already deleted. */
  async delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await findLive(tx, applicants, id);
      if (!current || !(await softDelete(tx, applicants, id))) return false;

      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Applicant, id },
        event: auditEvent.Deleted,
        description: 'Deleted applicant profile',
        old: current,
        attributes: defined(await lockRow(tx, applicants, id)),
      });
      return true;
    });
  }

  /** Restoring a live profile changes nothing, and logs nothing. */
  async restore(id: string): Promise<Applicant | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, applicants, id);
      if (!current) return null;
      if (current.deletedAt === null) return toApplicant(current);

      await restore(tx, applicants, id);
      const row = defined(await lockRow(tx, applicants, id));
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Applicant, id },
        event: auditEvent.Restored,
        description: 'Restored applicant profile',
        old: current,
        attributes: row,
      });
      return toApplicant(row);
    });
  }

  /**
   * Removes a soft-deleted profile for good (`record-not-deleted` otherwise),
   * refused while it has applications. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, applicants, id);
      if (
        !current ||
        !(await forceDelete(
          tx,
          applicants,
          id,
          'The applicant still has applications and cannot be deleted.',
        ))
      ) {
        return false;
      }

      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Applicant, id },
        event: auditEvent.ForceDeleted,
        description: 'Deleted applicant profile for good',
        old: current,
      });
      return true;
    });
  }
}
