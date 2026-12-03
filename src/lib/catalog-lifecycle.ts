import { and, eq, type InferSelectModel } from 'drizzle-orm';
import type { Transaction } from '../database/database.js';
import { auditEvent, type AuditEventEnum } from './enums/audit-event.js';
import {
  activate,
  type Deactivatable,
  deactivate,
  forceDelete,
  lockRow,
  notDeleted,
  restore,
  type SoftDeletable,
  softDelete,
} from './lifecycle.js';
import { defined } from './utils.js';

/**
 * The delete, restore, force delete and status writes that catalog records
 * (departments, courses, subjects, requirements) share; sections share all but
 * the status ones. Each runs in the caller's transaction, locks the row first, logs an audit entry only for a real change, and returns
 * the row, for the repository to map into its response.
 */

export type CatalogTable = SoftDeletable & Deactivatable;

type Entry<Row> = { event: AuditEventEnum; description: string; old?: Row; attributes?: Row };

export type CatalogRecords<T extends SoftDeletable> = {
  table: T;
  /** Lowercase, for audit descriptions and messages: "course". */
  noun: string;
  /** The repository's audit entry, which logs its response shape. */
  record: (tx: Transaction, id: string, entry: Entry<InferSelectModel<T>>) => Promise<unknown>;
};

/** A live row, locked until the transaction ends. */
export const findLive = async <T extends SoftDeletable>(
  tx: Transaction,
  table: T,
  id: string,
): Promise<InferSelectModel<T> | undefined> => {
  const [row] = await tx
    .select()
    .from(table)
    .where(and(eq(table.id, id), notDeleted(table)))
    .for('update');
  return row;
};

/** Soft delete. Whether it existed and wasn't already deleted. */
export const deleteRecord = async <T extends SoftDeletable>(
  tx: Transaction,
  { table, noun, record }: CatalogRecords<T>,
  id: string,
): Promise<boolean> => {
  const current = await findLive(tx, table, id);
  if (!current || !(await softDelete(tx, table, id))) return false;

  await record(tx, id, {
    event: auditEvent.Deleted,
    description: `Deleted ${noun}`,
    old: current,
    attributes: defined(await lockRow(tx, table, id)),
  });
  return true;
};

/** The restored row. A live one comes back unchanged, and nothing is logged. */
export const restoreRecord = async <T extends SoftDeletable>(
  tx: Transaction,
  { table, noun, record }: CatalogRecords<T>,
  id: string,
): Promise<InferSelectModel<T> | undefined> => {
  const current = await lockRow(tx, table, id);
  if (!current) return undefined;
  if (current['deletedAt'] === null) return current;

  await restore(tx, table, id);
  const row = defined(await lockRow(tx, table, id));
  await record(tx, id, {
    event: auditEvent.Restored,
    description: `Restored ${noun}`,
    old: current,
    attributes: row,
  });
  return row;
};

/**
 * Removes a soft-deleted row for good (`record-not-deleted` otherwise), refused
 * while anything references it. Returns the row as it was before.
 */
export const forceDeleteRecord = async <T extends SoftDeletable>(
  tx: Transaction,
  { table, noun, record }: CatalogRecords<T>,
  id: string,
): Promise<InferSelectModel<T> | undefined> => {
  const current = await lockRow(tx, table, id);
  if (
    !current ||
    !(await forceDelete(tx, table, id, `The ${noun} is still in use and cannot be deleted.`))
  ) {
    return undefined;
  }

  await record(tx, id, {
    event: auditEvent.ForceDeleted,
    description: `Deleted ${noun} for good`,
    old: current,
  });
  return current;
};

/** Logs only a real change; deactivating twice keeps the first time. */
export const changeStatus = async <T extends CatalogTable>(
  tx: Transaction,
  { table, noun, record }: CatalogRecords<T>,
  id: string,
  deactivated: boolean,
): Promise<InferSelectModel<T> | undefined> => {
  const current = await findLive(tx, table, id);
  if (!current) return undefined;
  if ((current['deactivatedAt'] !== null) === deactivated) return current;

  if (deactivated) await deactivate(tx, table, id);
  else await activate(tx, table, id);
  const row = defined(await lockRow(tx, table, id));

  await record(tx, id, {
    event: deactivated ? auditEvent.Deactivated : auditEvent.Activated,
    description: `${deactivated ? 'Deactivated' : 'Activated'} ${noun}`,
    old: current,
    attributes: row,
  });
  return row;
};
