import { Injectable } from "@nestjs/common";
import { ruleCode } from "../lib/enums/rule-code.js";
import { RuleViolation } from "../lib/rule-violation.js";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, count, eq, inArray } from "drizzle-orm";
import {
  type ListWindow,
  offsetOf,
  type Page,
  toPage,
} from "../lib/list-query.js";
import { User } from "./users.schema.js";
import type { Database, Transaction } from "../database/database.js";
import { userRoles, users } from "../database/schema.js";
import { role, type RoleEnum } from "../lib/enums/role.js";
import {
  hasChanges,
  normalizeEmail,
  rejectDuplicateEmail,
  rejectReferenced,
} from "../lib/utils.js";

export const toUser = (
  { id, name, email, emailVerifiedAt }: typeof users.$inferSelect,
  roles: RoleEnum[],
): User => ({
  id,
  name,
  email,
  emailVerifiedAt: emailVerifiedAt?.toISOString() ?? null,
  roles: [...roles].sort(),
});

/** Throws, rolling the transaction back, if `id` is the only admin. */
const keepAnAdmin = (tx: Transaction, id: string) => {
  const admins = tx
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .where(eq(userRoles.role, role.Admin))
    .all();

  if (admins.length === 1 && admins[0].userId === id) {
    throw new RuleViolation(
      ruleCode.LastAdmin,
      "The last admin can't be removed.",
    );
  }
};

type CreateUserInput = Pick<User, "name" | "email"> & {
  passwordHash: string;
  emailVerifiedAt?: Date | null;
};

type UpdateUserInput = Partial<Omit<CreateUserInput, "passwordHash">> & {
  id: string;
};

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async findAll(window: ListWindow): Promise<Page<User>> {
    const [rows, [{ total }]] = await Promise.all([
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
      ? await this.database
          .select()
          .from(userRoles)
          .where(inArray(userRoles.userId, ids))
      : [];
    const rolesByUser = new Map<string, RoleEnum[]>();
    for (const { userId, role: held } of assigned) {
      rolesByUser.set(userId, [...(rolesByUser.get(userId) ?? []), held]);
    }

    return toPage(
      rows.map((user) => toUser(user, rolesByUser.get(user.id) ?? [])),
      total,
      window,
    );
  }

  async create({
    name,
    email,
    passwordHash,
    emailVerifiedAt = null,
  }: CreateUserInput): Promise<User> {
    const normalized = normalizeEmail(email);

    try {
      // node:sqlite transactions are synchronous: they commit when the callback
      // returns, so it must not be async.
      return this.database.transaction((tx) => {
        const row = tx
          .insert(users)
          .values({
            name,
            email: normalized,
            password: passwordHash,
            emailVerifiedAt,
          })
          .returning()
          .get();
        tx.insert(userRoles)
          .values({ userId: row.id, role: role.Applicant })
          .run();

        return toUser(row, [role.Applicant]);
      });
    } catch (error) {
      return rejectDuplicateEmail(error);
    }
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.database
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return row ? this.withRoles(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.findRowByEmail(email);

    return row ? this.withRoles(row) : null;
  }

  async update({ id, name, email }: UpdateUserInput): Promise<User | null> {
    const current = await this.findById(id);
    if (!current) return null;

    const normalized = email ? normalizeEmail(email) : undefined;
    const emailChanged =
      normalized !== undefined && normalized !== current.email;

    const changes = {
      name,
      email: normalized,
      ...(emailChanged && { emailVerifiedAt: null }),
    };
    if (!hasChanges(changes)) return current;

    const [row] = await this.database
      .update(users)
      .set(changes)
      .where(eq(users.id, id))
      .returning()
      .catch(rejectDuplicateEmail);

    return row ? this.withRoles(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    try {
      // One transaction, so two requests can't each remove the other last admin.
      return this.database.transaction(
        (tx) => {
          keepAnAdmin(tx, id);

          const rows = tx
            .delete(users)
            .where(eq(users.id, id))
            .returning({ id: users.id })
            .all();

          return rows.length > 0;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      return rejectReferenced("Delete the user's applicant profile first.")(
        error,
      );
    }
  }

  /** Granting a role the user already has changes nothing. */
  async grantRole(userId: string, granted: RoleEnum): Promise<void> {
    await this.database
      .insert(userRoles)
      .values({ userId, role: granted })
      .onConflictDoNothing();
  }

  async revokeRole(userId: string, revoked: RoleEnum): Promise<void> {
    this.database.transaction(
      (tx) => {
        if (revoked === role.Admin) keepAnAdmin(tx, userId);

        tx.delete(userRoles)
          .where(and(eq(userRoles.userId, userId), eq(userRoles.role, revoked)))
          .run();
      },
      { behavior: "immediate" },
    );
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.database
      .update(users)
      .set({ password: passwordHash })
      .where(eq(users.id, id));
  }

  /** For password sign-in only. */
  async findCredentials(
    email: string,
  ): Promise<{ user: User; password: string } | null> {
    const row = await this.findRowByEmail(email);

    return row
      ? { user: await this.withRoles(row), password: row.password }
      : null;
  }

  /** Only if `email` is still the user's address: a link sent to an old one verifies nothing. */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    // One conditional update, so the address can't change between a read and the write.
    const rows = await this.database
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.email, normalizeEmail(email))))
      .returning({ id: users.id });

    return rows.length > 0;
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
