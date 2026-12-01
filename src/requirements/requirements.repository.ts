import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Requirement } from './entities/requirement.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { requirements } from '../database/schemas/catalog/requirement.js';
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
import { duplicateMessage, notDeleted } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';
import { toRequirement } from './requirement.mapper.js';

type Row = typeof requirements.$inferSelect;

export type CreateRequirementInput = Pick<Requirement, 'code' | 'name'> & {
  description?: string | null | undefined;
  isRequired?: boolean | undefined;
};

export type UpdateRequirementInput = Patch<CreateRequirementInput> & { id: string };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'requirements_code_key')) {
    throw new ConflictException(duplicateMessage('A requirement with this code'));
  }
  throw error;
};

const byId = (id: string) => eq(requirements.id, id);

@Injectable()
export class RequirementsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private record(
    tx: Transaction,
    id: string,
    entry: Pick<AuditEntry, 'event' | 'description'> & { old?: Row; attributes?: Row },
  ) {
    return this.audit.record(tx, {
      subject: { type: auditSubjectType.Requirement, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toRequirement(entry.old) }),
      ...(entry.attributes && { attributes: toRequirement(entry.attributes) }),
    });
  }

  private readonly lifecycle: CatalogRecords<typeof requirements> = {
    table: requirements,
    noun: 'requirement',
    record: (tx, id, entry) => this.record(tx, id, entry),
  };

  async create({
    code,
    name,
    description,
    isRequired,
  }: CreateRequirementInput): Promise<Requirement> {
    try {
      return await this.database.transaction(async (tx) => {
        const row = defined(
          (
            await tx
              .insert(requirements)
              .values({ code, name, description: description ?? null, isRequired })
              .returning()
          )[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created requirement',
          attributes: row,
        });

        return toRequirement(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow): Promise<Page<Requirement>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(requirements)
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(requirements).where(window.where),
    ]);

    return toPage(rows.map(toRequirement), defined(totals[0]).total, window);
  }

  /** A soft-deleted requirement is missing. */
  async findById(id: string): Promise<Requirement | null> {
    const [row] = await this.database
      .select()
      .from(requirements)
      .where(and(byId(id), notDeleted(requirements)))
      .limit(1);

    return row ? toRequirement(row) : null;
  }

  /** `description: null` clears it. */
  async update({ id, ...changes }: UpdateRequirementInput): Promise<Requirement | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await findLive(tx, requirements, id);
        if (!current) return null;
        if (!hasChanges(changes)) return toRequirement(current);

        const row = defined(
          (await tx.update(requirements).set(changes).where(byId(id)).returning())[0],
        );
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated requirement',
          old: current,
          attributes: row,
        });

        return toRequirement(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** Soft delete. Returns whether it existed and wasn't already deleted. */
  delete(id: string): Promise<boolean> {
    return this.database.transaction((tx) => deleteRecord(tx, this.lifecycle, id));
  }

  /** Restoring a live requirement changes nothing, and logs nothing. */
  async restore(id: string): Promise<Requirement | null> {
    const row = await this.database.transaction((tx) => restoreRecord(tx, this.lifecycle, id));
    return row ? toRequirement(row) : null;
  }

  /**
   * Removes a soft-deleted requirement for good (`record-not-deleted` otherwise),
   * refused while anything references it. Returns whether it existed.
   */
  async forceDelete(id: string): Promise<boolean> {
    const row = await this.database.transaction((tx) => forceDeleteRecord(tx, this.lifecycle, id));
    return row !== undefined;
  }

  deactivate(id: string): Promise<Requirement | null> {
    return this.changeStatus(id, true);
  }

  activate(id: string): Promise<Requirement | null> {
    return this.changeStatus(id, false);
  }

  private async changeStatus(id: string, deactivated: boolean): Promise<Requirement | null> {
    const row = await this.database.transaction((tx) =>
      changeStatus(tx, this.lifecycle, id, deactivated),
    );
    return row ? toRequirement(row) : null;
  }
}
