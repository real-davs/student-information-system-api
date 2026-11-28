import { and, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import z from "zod";
import type { Transaction } from "../database/database.js";
import { ruleCode } from "./enums/rule-code.js";
import { RuleViolation } from "./rule-violation.js";
import { rejectReferenced } from "./utils.js";

/**
 * Record lifecycle: soft delete, restore, force delete, deactivate, activate.
 *
 * Drizzle has no global soft-delete scope, so every read of a soft-deletable
 * table adds `notDeleted(table)` itself, and each repository has a test that a
 * soft-deleted row doesn't come back. Lists get it from `defineList({ trashed })`.
 *
 * The writes take the caller's transaction, so the caller's audit entry
 * (`AuditService.record(tx, …)` with `restored`, `force-deleted`, `activated` or
 * `deactivated`) commits with them. Each returns whether the record exists, for
 * the caller's 404.
 */

export type SoftDeletable = SQLiteTable & {
  id: SQLiteColumn;
  deletedAt: SQLiteColumn;
};

export type Deactivatable = SQLiteTable & {
  id: SQLiteColumn;
  deactivatedAt: SQLiteColumn;
};

export const trashedMode = z.enum(["with", "only"]);
export type TrashedMode = z.infer<typeof trashedMode>;

export const notDeleted = (table: SoftDeletable): SQL =>
  isNull(table.deletedAt);

/** Live rows by default; `with` adds the soft-deleted ones, `only` keeps just those. */
export const trashedScope = (
  table: SoftDeletable,
  mode?: TrashedMode,
): SQL | undefined => {
  if (mode === "with") return undefined;
  if (mode === "only") return isNotNull(table.deletedAt);
  return notDeleted(table);
};

const findRow = (
  tx: Transaction,
  table: SQLiteTable & { id: SQLiteColumn },
  id: string,
) =>
  tx.select().from(table).where(eq(table.id, id)).get() as
    Record<string, unknown> | undefined;

/** Sets `deletedAt`. An already deleted record counts as missing. */
export const softDelete = (
  tx: Transaction,
  table: SoftDeletable,
  id: string,
): boolean =>
  tx
    .update(table)
    .set({ deletedAt: new Date() } as never)
    .where(and(eq(table.id, id), notDeleted(table)))
    .returning({ id: table.id })
    .all().length > 0;

/** Clears `deletedAt`. Restoring a live record changes nothing. */
export const restore = (
  tx: Transaction,
  table: SoftDeletable,
  id: string,
): boolean => {
  if (!findRow(tx, table, id)) return false;

  tx.update(table)
    .set({ deletedAt: null } as never)
    .where(eq(table.id, id))
    .run();
  return true;
};

/**
 * Removes the row for good: only once it's soft-deleted (`record-not-deleted`),
 * and never while other rows reference it (a plain 409 with `referencedMessage`).
 */
export const forceDelete = (
  tx: Transaction,
  table: SoftDeletable,
  id: string,
  referencedMessage: string,
): boolean => {
  const row = findRow(tx, table, id);
  if (!row) return false;

  if (row.deletedAt === null) {
    throw new RuleViolation(
      ruleCode.RecordNotDeleted,
      "Delete the record before deleting it for good.",
    );
  }

  try {
    tx.delete(table).where(eq(table.id, id)).run();
  } catch (error) {
    return rejectReferenced(referencedMessage)(error);
  }
  return true;
};

/** Sets `deactivatedAt`, keeping the first time when already deactivated. */
export const deactivate = (
  tx: Transaction,
  table: Deactivatable,
  id: string,
): boolean => {
  if (!findRow(tx, table, id)) return false;

  tx.update(table)
    .set({ deactivatedAt: new Date() } as never)
    .where(and(eq(table.id, id), isNull(table.deactivatedAt)))
    .run();
  return true;
};

export const activate = (
  tx: Transaction,
  table: Deactivatable,
  id: string,
): boolean => {
  if (!findRow(tx, table, id)) return false;

  tx.update(table)
    .set({ deactivatedAt: null } as never)
    .where(eq(table.id, id))
    .run();
  return true;
};

/** For anything new that would use the record (`record-deactivated`). */
export const requireActive = (
  record: { deactivatedAt: Date | string | null },
  name = "The record",
): void => {
  if (record.deactivatedAt !== null) {
    throw new RuleViolation(
      ruleCode.RecordDeactivated,
      `${name} is deactivated.`,
    );
  }
};

/** The 409 message for a unique value that a soft-deleted row may hold. */
export const duplicateMessage = (what: string) =>
  `${what} already exists, possibly deleted. Restore that record instead.`;
