import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { User } from './entities/user.entity.js';
import { AuditService } from '../audit-log/audit.service.js';
import { userRoles } from '../database/schemas/users/user-roles.js';
import { users } from '../database/schemas/users/user.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { role, type RoleEnum } from '../lib/enums/role.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { activate as activateRow, deactivate as deactivateRow, lockRow } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import {
  defined,
  type Patch,
  hasChanges,
  normalizeEmail,
  rejectDuplicateEmail,
} from '../lib/utils.js';
import { toUser } from './user.mapper.js';

/** The user's roles, sorted, as the transaction sees them. */
const rolesIn = async (tx: Transaction, userId: string): Promise<RoleEnum[]> => {
  const rows = await tx
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));

  return rows.map((entry) => entry.role).toSorted();
};

/**
 * Throws, rolling the transaction back, if `id` is the only admin. Every revoke
 * of the admin role takes the same lock first, so two admins revoking each
 * other can't both see the other one still there.
 */
const keepAnAdmin = async (tx: Transaction, id: string) => {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('user_roles.admin'))`);

  const admins = await tx
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .where(eq(userRoles.role, role.Admin));

  if (admins.length === 1 && admins[0]?.userId === id) {
    throw new RuleViolation(ruleCode.LastAdmin, "The last admin can't be removed.");
  }
};

type UserRow = typeof users.$inferSelect;

export type CreateUserInput = Pick<User, 'name' | 'email'> & {
  /** Null for an account that sets its password through a welcome link. */
  passwordHash: string | null;
  emailVerifiedAt?: Date | null;
  /** Sign-up's default is the applicant role. */
  roles?: RoleEnum[];
};

export type UpdateUserInput = Patch<Omit<CreateUserInput, 'passwordHash' | 'roles'>> & {
  id: string;
};

/** What `deactivate()` and `activate()` did: `changed` is false when it already was. */
export type StatusChange = { user: User; changed: boolean };

/**
 * Creates the account and its roles in the caller's transaction, for a feature
 * that creates its record with the account (teachers). A taken email is a unique
 * violation the caller turns into its 409.
 */
export const insertUser = async (
  tx: Transaction,
  audit: AuditService,
  { name, email, passwordHash, emailVerifiedAt = null, roles = [role.Applicant] }: CreateUserInput,
): Promise<User> => {
  const granted = [...new Set(roles)];
  const [inserted] = await tx
    .insert(users)
    .values({ name, email: normalizeEmail(email), password: passwordHash, emailVerifiedAt })
    .returning();
  const row = defined(inserted);
  await tx.insert(userRoles).values(granted.map((held) => ({ userId: row.id, role: held })));

  const user = toUser(row, granted);
  await audit.record(tx, {
    subject: { type: auditSubjectType.User, id: row.id },
    event: auditEvent.Created,
    description: 'Created user',
    attributes: user,
  });

  return user;
};

/**
 * Changes the name and email in the caller's transaction. A new email is
 * unverified. Returns the row, or `undefined` when the account is missing.
 */
export const updateUser = async (
  tx: Transaction,
  audit: AuditService,
  { id, name, email }: UpdateUserInput,
): Promise<UserRow | undefined> => {
  const current = await lockRow(tx, users, id);
  if (!current) return undefined;

  const normalized = email ? normalizeEmail(email) : undefined;
  const emailChanged = normalized !== undefined && normalized !== current.email;
  const changes = {
    name,
    email: normalized,
    ...(emailChanged && { emailVerifiedAt: null }),
  };
  if (!hasChanges(changes)) return current;

  const [updated] = await tx.update(users).set(changes).where(eq(users.id, id)).returning();
  await audit.record(tx, {
    subject: { type: auditSubjectType.User, id },
    event: auditEvent.Updated,
    description: 'Updated user',
    old: current,
    attributes: defined(updated),
  });

  return updated;
};

/**
 * Deactivates or activates the account in the caller's transaction. Logs only a
 * real change, so callers (and account emails) can rely on `changed`.
 */
export const changeUserStatus = async (
  tx: Transaction,
  audit: AuditService,
  id: string,
  deactivated: boolean,
): Promise<StatusChange | null> => {
  const old = await lockRow(tx, users, id);
  if (!old) return null;

  const roles = await rolesIn(tx, id);
  if ((old.deactivatedAt !== null) === deactivated) {
    return { user: toUser(old, roles), changed: false };
  }

  if (deactivated) await deactivateRow(tx, users, id);
  else await activateRow(tx, users, id);
  const row = defined((await tx.select().from(users).where(eq(users.id, id)))[0]);

  await audit.record(tx, {
    subject: { type: auditSubjectType.User, id },
    event: deactivated ? auditEvent.Deactivated : auditEvent.Activated,
    description: deactivated ? 'Deactivated user' : 'Activated user',
    old,
    attributes: row,
  });

  return { user: toUser(row, roles), changed: true };
};

const recordRoles = async (
  tx: Transaction,
  audit: AuditService,
  userId: string,
  before: RoleEnum[],
): Promise<void> => {
  await audit.record(tx, {
    subject: { type: auditSubjectType.User, id: userId },
    event: auditEvent.RolesAssigned,
    description: 'Changed roles',
    old: { roles: before },
    attributes: { roles: await rolesIn(tx, userId) },
  });
};

/**
 * Grants the role in the caller's transaction. Granting a role the user already
 * has changes nothing, and logs nothing.
 */
export const grantUserRole = async (
  tx: Transaction,
  audit: AuditService,
  userId: string,
  granted: RoleEnum,
): Promise<void> => {
  // Role changes to one user wait for each other, so each entry's before and
  // after are right.
  await lockRow(tx, users, userId);
  const before = await rolesIn(tx, userId);
  const inserted = await tx
    .insert(userRoles)
    .values({ userId, role: granted })
    .onConflictDoNothing()
    .returning();

  if (inserted.length > 0) await recordRoles(tx, audit, userId, before);
};

@Injectable()
export class UsersRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  async findAll(window: ListWindow): Promise<Page<User>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(users)
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(users).where(window.where),
    ]);

    const ids = rows.map((row) => row.id);
    const assigned = ids.length
      ? await this.database.select().from(userRoles).where(inArray(userRoles.userId, ids))
      : [];
    const rolesByUser = new Map<string, RoleEnum[]>();
    for (const { userId, role: held } of assigned) {
      rolesByUser.set(userId, [...(rolesByUser.get(userId) ?? []), held]);
    }

    return toPage(
      rows.map((user) => toUser(user, rolesByUser.get(user.id) ?? [])),
      defined(totals[0]).total,
      window,
    );
  }

  async create(input: CreateUserInput): Promise<User> {
    try {
      // Awaited, so a unique violation is caught here.
      return await this.database.transaction((tx) => insertUser(tx, this.audit, input));
    } catch (error) {
      return rejectDuplicateEmail(error);
    }
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.database.select().from(users).where(eq(users.id, id)).limit(1);

    return row ? this.withRoles(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.findRowByEmail(email);

    return row ? this.withRoles(row) : null;
  }

  async update(input: UpdateUserInput): Promise<User | null> {
    let row: UserRow | undefined;
    try {
      row = await this.database.transaction((tx) => updateUser(tx, this.audit, input));
    } catch (error) {
      return rejectDuplicateEmail(error);
    }

    return row ? this.withRoles(row) : null;
  }

  /** Accounts are deactivated, never deleted, so audit entries keep their causer. */
  deactivate(id: string): Promise<StatusChange | null> {
    return this.changeStatus(id, true);
  }

  activate(id: string): Promise<StatusChange | null> {
    return this.changeStatus(id, false);
  }

  /** Granting a role the user already has changes nothing, and logs nothing. */
  async grantRole(userId: string, granted: RoleEnum): Promise<void> {
    await this.database.transaction((tx) => grantUserRole(tx, this.audit, userId, granted));
  }

  async revokeRole(userId: string, revoked: RoleEnum): Promise<void> {
    await this.database.transaction(async (tx) => {
      // The admin lock comes before the user's row, in every transaction that takes both.
      if (revoked === role.Admin) await keepAnAdmin(tx, userId);
      await lockRow(tx, users, userId);

      const before = await rolesIn(tx, userId);
      const deleted = await tx
        .delete(userRoles)
        .where(and(eq(userRoles.userId, userId), eq(userRoles.role, revoked)))
        .returning();

      if (deleted.length > 0) await recordRoles(tx, this.audit, userId, before);
    });
  }

  /** Not audited: the password is the only column it changes, and it's never logged. */
  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.database.update(users).set({ password: passwordHash }).where(eq(users.id, id));
  }

  /** For password sign-in only. */
  async findCredentials(email: string): Promise<{ user: User; password: string | null } | null> {
    const row = await this.findRowByEmail(email);

    return row ? { user: await this.withRoles(row), password: row.password } : null;
  }

  /** Only if `email` is still the user's address: a link sent to an old one verifies nothing. */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      // The address is checked by the update itself, and the lock keeps `old`
      // what the update changed.
      const old = await lockRow(tx, users, id);
      const [row] = await tx
        .update(users)
        .set({ emailVerifiedAt: new Date() })
        .where(and(eq(users.id, id), eq(users.email, normalizeEmail(email))))
        .returning();
      if (!old || !row) return false;

      await this.audit.record(tx, {
        subject: { type: auditSubjectType.User, id },
        event: auditEvent.Updated,
        description: 'Verified email address',
        old,
        attributes: row,
      });
      return true;
    });
  }

  private changeStatus(id: string, deactivated: boolean): Promise<StatusChange | null> {
    return this.database.transaction((tx) => changeUserStatus(tx, this.audit, id, deactivated));
  }

  private async withRoles(row: typeof users.$inferSelect): Promise<User> {
    const assigned = await this.database
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, row.id));

    return toUser(
      row,
      assigned.map((entry) => entry.role),
    );
  }

  private async findRowByEmail(email: string) {
    const [row] = await this.database
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)))
      .limit(1);

    return row;
  }
}
