import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { RequisiteTypeEnum } from '../../lib/enums/requisite-type.js';
import type { SubjectCategoryEnum } from '../../lib/enums/subject-category.js';
import type { TermKindEnum } from '../../lib/enums/term-kind.js';
import type { YearLevelEnum } from '../../lib/enums/year-level.js';
import type { CurriculumSubject } from './entities/curriculum-subject.entity.js';
import { type AuditEntry, AuditService } from '../../audit-log/audit.service.js';
import { curriculumRequisites } from '../../database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../../database/schemas/catalog/curriculum-subject.js';
import { curricula } from '../../database/schemas/catalog/curriculum.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { lockRow } from '../../lib/lifecycle.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../../lib/utils.js';
import { validationException } from '../../lib/validation-errors.js';
import { requireUsableSubject } from '../../subjects/subject-reference.js';
import { requireDraft } from '../curriculum-state.js';
import { createsCycle } from '../requisite-graph.js';
import { inCurriculum, loadCurriculumSubjects } from './curriculum-subjects.query.js';

type Row = typeof curriculumSubjects.$inferSelect;
type LinkRow = typeof curriculumRequisites.$inferSelect;

type Placement = { yearLevel: YearLevelEnum; term: TermKindEnum; category: SubjectCategoryEnum };

export type AddCurriculumSubjectInput = Placement & { subjectId: string };

export type UpdateCurriculumSubjectInput = Patch<Placement>;

export type AddRequisiteInput = { requisiteId: string; type: RequisiteTypeEnum };

/** What the audit log keeps of a curriculum subject or a requisite. */
const loggedPlacement = ({ curriculumId, subjectId, yearLevel, term, category }: Row) => ({
  curriculumId,
  subjectId,
  yearLevel,
  term,
  category,
});
const loggedLink = ({ curriculumSubjectId, requisiteId, type }: LinkRow) => ({
  curriculumSubjectId,
  requisiteId,
  type,
});

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'curriculum_subjects_curriculum_id_subject_id_key')) {
    throw new ConflictException('The subject is already in this curriculum.');
  }
  throw error;
};

const invalidRequisite = (message: string) =>
  validationException([{ path: ['requisiteId'], message }]);

/**
 * A curriculum's subjects and their requisites. Every write locks the
 * curriculum first, so it stays a draft until the write commits and two
 * requisite writes can't close a cycle between them. Each method returns null
 * when the curriculum, or the curriculum subject in it, doesn't exist.
 */
@Injectable()
export class CurriculumSubjectsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private record(
    tx: Transaction,
    subject: AuditEntry['subject'],
    curriculumId: string,
    entry: Pick<AuditEntry, 'event' | 'description' | 'old' | 'attributes'>,
  ) {
    return this.audit.record(tx, { subject, ...entry, properties: { curriculumId } });
  }

  /** The curriculum, locked; null when missing. Writes also need it to be a draft. */
  private async lockDraft(tx: Transaction, curriculumId: string): Promise<boolean> {
    const curriculum = await lockRow(tx, curricula, curriculumId);
    if (!curriculum) return false;
    requireDraft(curriculum);
    return true;
  }

  private async findIn(tx: Transaction, curriculumId: string, id: string): Promise<Row | null> {
    const [row] = await tx
      .select()
      .from(curriculumSubjects)
      .where(inCurriculum(curriculumId, id))
      .for('update');
    return row ?? null;
  }

  private async one(
    database: Database | Transaction,
    curriculumId: string,
    id: string,
  ): Promise<CurriculumSubject> {
    return defined((await loadCurriculumSubjects(database, inCurriculum(curriculumId, id)))[0]);
  }

  /** Null when the curriculum doesn't exist. */
  async findAll(curriculumId: string): Promise<CurriculumSubject[] | null> {
    const [curriculum] = await this.database
      .select({ id: curricula.id })
      .from(curricula)
      .where(eq(curricula.id, curriculumId))
      .limit(1);
    if (!curriculum) return null;

    return loadCurriculumSubjects(this.database, inCurriculum(curriculumId));
  }

  async findById(curriculumId: string, id: string): Promise<CurriculumSubject | null> {
    return (await loadCurriculumSubjects(this.database, inCurriculum(curriculumId, id)))[0] ?? null;
  }

  /** The subject must be active and not already in the curriculum. */
  async add(
    curriculumId: string,
    { subjectId, yearLevel, term, category }: AddCurriculumSubjectInput,
  ): Promise<CurriculumSubject | null> {
    try {
      return await this.database.transaction(async (tx) => {
        if (!(await this.lockDraft(tx, curriculumId))) return null;
        await requireUsableSubject(tx, subjectId);

        const row = defined(
          (
            await tx
              .insert(curriculumSubjects)
              .values({ curriculumId, subjectId, yearLevel, term, category })
              .returning()
          )[0],
        );
        await this.record(
          tx,
          { type: auditSubjectType.CurriculumSubject, id: row.id },
          curriculumId,
          {
            event: auditEvent.Created,
            description: 'Added subject to curriculum',
            attributes: loggedPlacement(row),
          },
        );

        return this.one(tx, curriculumId, row.id);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /** Moves the subject to another year or term, or changes its category. */
  update(
    curriculumId: string,
    id: string,
    { yearLevel, term, category }: UpdateCurriculumSubjectInput,
  ): Promise<CurriculumSubject | null> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockDraft(tx, curriculumId))) return null;
      const current = await this.findIn(tx, curriculumId, id);
      if (!current) return null;

      const changes = { yearLevel, term, category };
      if (hasChanges(changes)) {
        const row = defined(
          (
            await tx
              .update(curriculumSubjects)
              .set(changes)
              .where(eq(curriculumSubjects.id, id))
              .returning()
          )[0],
        );
        await this.record(tx, { type: auditSubjectType.CurriculumSubject, id }, curriculumId, {
          event: auditEvent.Updated,
          description: 'Updated curriculum subject',
          old: loggedPlacement(current),
          attributes: loggedPlacement(row),
        });
      }

      return this.one(tx, curriculumId, id);
    });
  }

  /**
   * Removes the subject and what it requires. Refused while another subject
   * requires it (`curriculum-subject-required`). Returns whether it existed.
   */
  remove(curriculumId: string, id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockDraft(tx, curriculumId))) return false;
      const current = await this.findIn(tx, curriculumId, id);
      if (!current) return false;

      const [dependent] = await tx
        .select({ id: curriculumRequisites.id })
        .from(curriculumRequisites)
        .where(eq(curriculumRequisites.requisiteId, id))
        .limit(1);
      if (dependent) {
        throw new RuleViolation(
          ruleCode.CurriculumSubjectRequired,
          'Another subject in the curriculum requires this one. Remove that requisite first.',
        );
      }

      await tx.delete(curriculumSubjects).where(eq(curriculumSubjects.id, id));
      await this.record(tx, { type: auditSubjectType.CurriculumSubject, id }, curriculumId, {
        event: auditEvent.Deleted,
        description: 'Removed subject from curriculum',
        old: loggedPlacement(current),
      });
      return true;
    });
  }

  /**
   * Makes the subject require another one in the same curriculum. Invalid input:
   * a requisite from elsewhere, the subject itself, two subjects already linked
   * either way, or a prerequisite that closes a cycle.
   */
  addRequisite(
    curriculumId: string,
    id: string,
    { requisiteId, type }: AddRequisiteInput,
  ): Promise<CurriculumSubject | null> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockDraft(tx, curriculumId))) return null;
      if (!(await this.findIn(tx, curriculumId, id))) return null;

      if (requisiteId === id) {
        throw invalidRequisite('A subject cannot require itself');
      }
      if (!(await this.findIn(tx, curriculumId, requisiteId))) {
        throw invalidRequisite('No such subject in this curriculum');
      }

      const links = await tx
        .select({
          from: curriculumRequisites.curriculumSubjectId,
          to: curriculumRequisites.requisiteId,
          type: curriculumRequisites.type,
        })
        .from(curriculumRequisites)
        .innerJoin(
          curriculumSubjects,
          eq(curriculumRequisites.curriculumSubjectId, curriculumSubjects.id),
        )
        .where(eq(curriculumSubjects.curriculumId, curriculumId));

      if (
        links.some(
          (link) =>
            (link.from === id && link.to === requisiteId) ||
            (link.from === requisiteId && link.to === id),
        )
      ) {
        throw invalidRequisite('The two subjects are already linked');
      }
      if (
        type === 'prerequisite' &&
        createsCycle(
          links.filter((link) => link.type === 'prerequisite'),
          id,
          requisiteId,
        )
      ) {
        throw invalidRequisite('The prerequisite would create a cycle');
      }

      const row = defined(
        (
          await tx
            .insert(curriculumRequisites)
            .values({ curriculumSubjectId: id, requisiteId, type })
            .returning()
        )[0],
      );
      await this.record(
        tx,
        { type: auditSubjectType.CurriculumRequisite, id: row.id },
        curriculumId,
        { event: auditEvent.Created, description: 'Added requisite', attributes: loggedLink(row) },
      );

      return this.one(tx, curriculumId, id);
    });
  }

  /** Returns whether the link existed. */
  removeRequisite(curriculumId: string, id: string, requisiteId: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      if (!(await this.lockDraft(tx, curriculumId))) return false;
      if (!(await this.findIn(tx, curriculumId, id))) return false;

      const [row] = await tx
        .delete(curriculumRequisites)
        .where(
          and(
            eq(curriculumRequisites.curriculumSubjectId, id),
            eq(curriculumRequisites.requisiteId, requisiteId),
          ),
        )
        .returning();
      if (!row) return false;

      await this.record(
        tx,
        { type: auditSubjectType.CurriculumRequisite, id: row.id },
        curriculumId,
        { event: auditEvent.Deleted, description: 'Removed requisite', old: loggedLink(row) },
      );
      return true;
    });
  }
}
