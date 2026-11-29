import { and, eq, gte, lte, or, sql } from "drizzle-orm";
import z from "zod";
import { auditLog } from "../database/schema.js";
import { auditEvent } from "../lib/enums/audit-event.js";
import { auditSubjectType } from "../lib/enums/audit-subject-type.js";
import { defineList, filterBy } from "../lib/list-query.js";

/** `GET /audit-log`, newest first. */
export const auditLogList = defineList<"causer">({
  sort: {
    id: auditLog.id,
    createdAt: auditLog.createdAt,
  },
  defaultSort: "-createdAt,-id",
  tiebreaker: auditLog.id,
  filter: {
    subjectType: filterBy(z.enum(auditSubjectType), (type) =>
      eq(auditLog.subjectType, type),
    ),
    subjectId: filterBy(z.string(), (id) => eq(auditLog.subjectId, id)),
    causerId: filterBy(z.string(), (id) => eq(auditLog.causerId, id)),
    event: filterBy(z.enum(auditEvent), (event) => eq(auditLog.event, event)),
    createdFrom: filterBy(
      z.coerce.date().describe("Inclusive, an ISO 8601 date or date-time."),
      (from) => gte(auditLog.createdAt, from),
    ),
    createdTo: filterBy(
      z.coerce.date().describe("Inclusive, an ISO 8601 date or date-time."),
      (to) => lte(auditLog.createdAt, to),
    ),
    // One application's history: its own entries, and those of the records
    // that belong to it (documents, removed ones too), which name it in
    // `properties`.
    applicationId: filterBy(z.string(), (id) =>
      or(
        and(
          eq(auditLog.subjectType, auditSubjectType.Application),
          eq(auditLog.subjectId, id),
        ),
        eq(sql`json_extract(${auditLog.properties}, '$.applicationId')`, id),
      ),
    ),
  },
  // Anyone who reads the log may see who made each change.
  include: { causer: () => true },
});
