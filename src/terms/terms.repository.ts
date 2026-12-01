import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, ne, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Term } from './entities/term.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { terms } from '../database/schemas/catalog/term.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { lockRow } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import {
  defined,
  hasChanges,
  isUniqueViolation,
  type Patch,
  rejectReferenced,
} from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { ENDS_BEFORE_START_MESSAGE } from './dto/create-term.dto.js';
import { toTerm } from './term.mapper.js';
import { resolveUnitLimit } from './unit-limit.js';

type Row = typeof terms.$inferSelect;

export type CreateTermInput = Pick<Term, 'schoolYear' | 'term' | 'startsOn' | 'endsOn'> & {
  defaultUnitLimit?: number | null | undefined;
};

export type UpdateTermInput = Patch<CreateTermInput> & { id: string };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'terms_school_year_term_key')) {
    throw new ConflictException('This school year already has that term.');
  }
  throw error;
};

const byId = (id: string) => eq(terms.id, id);

@Injectable()
export class TermsRepository {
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
      subject: { type: auditSubjectType.Term, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toTerm(entry.old) }),
      ...(entry.attributes && { attributes: toTerm(entry.attributes) }),
    });
  }

  /** A midyear term with no limit gets `MIDYEAR_UNIT_LIMIT`. Never current. */
  async create({
    schoolYear,
    term,
    startsOn,
    endsOn,
    defaultUnitLimit,
  }: CreateTermInput): Promise<Term> {
    try {
      return await this.database.transaction(async (tx) => {
        const row = defined(
          (
            await tx
              .insert(terms)
              .values({
                schoolYear,
                term,
                startsOn,
                endsOn,
                defaultUnitLimit: resolveUnitLimit({ term, requested: defaultUnitLimit }),
              })
              .returning()
          )[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created term',
          attributes: row,
        });

        return toTerm(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow): Promise<Page<Term>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select()
        .from(terms)
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(terms).where(window.where),
    ]);

    return toPage(rows.map(toTerm), defined(totals[0]).total, window);
  }

  async findById(id: string): Promise<Term | null> {
    const [row] = await this.database.select().from(terms).where(byId(id)).limit(1);
    return row ? toTerm(row) : null;
  }

  /**
   * The dates are checked against the stored ones when only one changes. Moving
   * the term away from midyear clears its default limit unless the request sets one.
   */
  async update({
    id,
    schoolYear,
    term,
    startsOn,
    endsOn,
    defaultUnitLimit,
  }: UpdateTermInput): Promise<Term | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await lockRow(tx, terms, id);
        if (!current) return null;

        if ((endsOn ?? current.endsOn) <= (startsOn ?? current.startsOn)) {
          throw validationException([{ path: ['endsOn'], message: ENDS_BEFORE_START_MESSAGE }]);
        }

        const limit = resolveUnitLimit({
          term: term ?? current.term,
          requested: defaultUnitLimit,
          previous: current,
        });
        const changes = {
          schoolYear,
          term,
          startsOn,
          endsOn,
          defaultUnitLimit: limit === current.defaultUnitLimit ? undefined : limit,
        };
        if (!hasChanges(changes)) return toTerm(current);

        const row = defined((await tx.update(terms).set(changes).where(byId(id)).returning())[0]);
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated term',
          old: current,
          attributes: row,
        });

        return toTerm(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /**
   * A hard delete. Refused for the current term (`term-is-current`) and while
   * anything references it. Returns whether it existed.
   */
  delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, terms, id);
      if (!current) return false;

      if (current.isCurrent) {
        throw new RuleViolation(
          ruleCode.TermIsCurrent,
          'The current term cannot be deleted. Set another term as current first.',
        );
      }

      try {
        await tx.delete(terms).where(byId(id));
      } catch (error) {
        return rejectReferenced('The term is still in use and cannot be deleted.')(error);
      }
      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted term',
        old: current,
      });
      return true;
    });
  }

  /**
   * Makes this the one current term, unsetting the previous one. Each change has
   * its own audit entry. Setting the current term again changes nothing.
   */
  setCurrent(id: string): Promise<Term | null> {
    return this.database.transaction(async (tx) => {
      // Two requests setting different terms would each unset the old one and
      // both set theirs; this one waits for the other to commit.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('terms.current'))`);

      const target = await lockRow(tx, terms, id);
      if (!target) return null;
      if (target.isCurrent) return toTerm(target);

      // At most one, by `terms_is_current_key`.
      const [previous] = await tx
        .update(terms)
        .set({ isCurrent: false })
        .where(and(eq(terms.isCurrent, true), ne(terms.id, id)))
        .returning();
      if (previous) {
        await this.record(tx, previous.id, {
          event: auditEvent.CurrentUnset,
          description: 'Unset current term',
          old: { ...previous, isCurrent: true },
          attributes: previous,
        });
      }

      const row = defined(
        (await tx.update(terms).set({ isCurrent: true }).where(byId(id)).returning())[0],
      );
      await this.record(tx, id, {
        event: auditEvent.CurrentSet,
        description: 'Set current term',
        old: target,
        attributes: row,
      });
      return toTerm(row);
    });
  }
}
