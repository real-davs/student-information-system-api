import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, eq, getColumns } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import type { AuditLogEntry } from './entities/audit-log-entry.entity.js';
import { auditLog } from '../database/schemas/audit-log/audit-log.js';
import { users } from '../database/schemas/users/user.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { defined } from '../lib/utils.js';

/** Reads only: entries are written by AuditService, inside each write. */
@Injectable()
export class AuditLogRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async findAll(window: ListWindow<'causer'>): Promise<Page<AuditLogEntry>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select({
          entry: getColumns(auditLog),
          causer: { id: users.id, name: users.name },
        })
        .from(auditLog)
        .leftJoin(users, eq(auditLog.causerId, users.id))
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(auditLog).where(window.where),
    ]);

    return toPage(
      rows.map(({ entry, causer }) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
        ...(window.include.has('causer') && { causer }),
      })),
      defined(totals[0]).total,
      window,
    );
  }
}
