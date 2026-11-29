import { Injectable } from "@nestjs/common";
import { AuthenticationContext } from "@nestjs/authentication";
import type { Transaction } from "../database/database.js";
import { type AuditChanges, auditLog } from "../database/schema.js";
import { auditEvent, type AuditEventEnum } from "../lib/enums/audit-event.js";
import type { AuditSubjectTypeEnum } from "../lib/enums/audit-subject-type.js";
import type { User } from "../users/users.schema.js";

type Values = Record<string, unknown>;

export type AuditEntry = {
  subject: { type: AuditSubjectTypeEnum; id: string };
  event: AuditEventEnum;
  /** For people reading the log: "Submitted application". */
  description: string;
  /** The record before the write. Leave out for a create. */
  old?: Values;
  /** The record after the write. Leave out for a delete. */
  attributes?: Values;
  /**
   * Extra context. A record that belongs to an application (a document, a note,
   * a decision) puts `applicationId` here, for the application's history.
   */
  properties?: Values;
};

/** Never logged: secrets, storage keys, and timestamps every write moves. */
const isHidden = (key: string) =>
  key === "password" ||
  key === "path" ||
  /token/i.test(key) ||
  key === "createdAt" ||
  key === "updatedAt";

const toJson = (value: unknown): unknown =>
  value instanceof Date ? value.toISOString() : value;

/** The values worth logging, in a form JSON keeps. */
const clean = (values: Values): Values =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([key, value]) => !isHidden(key) && value !== undefined)
      .map(([key, value]) => [key, toJson(value)]),
  );

const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** Only the keys whose value the write changed, on both sides. */
const dirty = (old: Values, attributes: Values): AuditChanges => {
  const keys = [...new Set([...Object.keys(old), ...Object.keys(attributes)])];
  const changed = keys.filter((key) => !same(old[key], attributes[key]));

  return {
    old: Object.fromEntries(changed.map((key) => [key, old[key] ?? null])),
    attributes: Object.fromEntries(
      changed.map((key) => [key, attributes[key] ?? null]),
    ),
  };
};

/**
 * Writes the audit log. Drizzle has no model events, so every write records its
 * own entry, through the transaction it runs in: a write that rolls back leaves
 * no entry. Nothing else writes `audit_log`, and no route does.
 */
@Injectable()
export class AuditService {
  constructor(private readonly context: AuthenticationContext<User>) {}

  /**
   * Synchronous, like `node:sqlite` transactions. The causer is the signed-in
   * user, or null outside a request (scripts, scheduled jobs) and for anonymous
   * ones (sign-up, email links).
   *
   * An `updated` entry that changed nothing worth logging (no column, or only a
   * hidden one such as the password) isn't written. Returns whether it was.
   */
  record(tx: Transaction, entry: AuditEntry): boolean {
    const old = entry.old && clean(entry.old);
    const attributes = entry.attributes && clean(entry.attributes);
    const changes: AuditChanges =
      old && attributes
        ? dirty(old, attributes)
        : { ...(old && { old }), ...(attributes && { attributes }) };

    if (
      entry.event === auditEvent.Updated &&
      Object.keys(changes.attributes ?? {}).length === 0
    ) {
      return false;
    }

    tx.insert(auditLog)
      .values({
        event: entry.event,
        description: entry.description,
        subjectType: entry.subject.type,
        subjectId: entry.subject.id,
        causerId: this.context.user?.id ?? null,
        changes,
        properties: entry.properties ? clean(entry.properties) : null,
      })
      .run();
    return true;
  }
}
