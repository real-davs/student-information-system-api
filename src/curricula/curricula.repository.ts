import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, eq, getColumns } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Curriculum } from './entities/curriculum.entity.js';
import { type AuditEntry, AuditService } from '../audit-log/audit.service.js';
import { requireUsableCourse } from '../courses/course-reference.js';
import { toCourse } from '../courses/course.mapper.js';
import { courses } from '../database/schemas/catalog/course.js';
import { curricula } from '../database/schemas/catalog/curriculum.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { lockRow } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined, hasChanges, isUniqueViolation, type Patch } from '../lib/utils.js';
import { requireDraft, requireStatus } from './curriculum-state.js';
import { toCurriculum } from './curriculum.mapper.js';
import {
  curriculumSubjectsByCurriculum,
  hasSubjects,
  inCurriculum,
  loadCurriculumSubjects,
} from './subjects/curriculum-subjects.query.js';

type Row = typeof curricula.$inferSelect;

export type CreateCurriculumInput = Pick<Curriculum, 'courseId' | 'intakeSchoolYear'>;

export type UpdateCurriculumInput = Patch<CreateCurriculumInput> & { id: string };

const rejectDuplicate = (error: unknown): never => {
  if (isUniqueViolation(error, 'curricula_course_id_intake_school_year_key')) {
    throw new ConflictException('The course already has a curriculum for this intake year.');
  }
  throw error;
};

const byId = (id: string) => eq(curricula.id, id);

@Injectable()
export class CurriculaRepository {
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
      subject: { type: auditSubjectType.Curriculum, id },
      event: entry.event,
      description: entry.description,
      ...(entry.old && { old: toCurriculum(entry.old) }),
      ...(entry.attributes && { attributes: toCurriculum(entry.attributes) }),
    });
  }

  /** A draft. The course must exist and be active (`record-deactivated`). */
  async create({ courseId, intakeSchoolYear }: CreateCurriculumInput): Promise<Curriculum> {
    try {
      return await this.database.transaction(async (tx) => {
        await requireUsableCourse(tx, courseId);

        const row = defined(
          (await tx.insert(curricula).values({ courseId, intakeSchoolYear }).returning())[0],
        );
        await this.record(tx, row.id, {
          event: auditEvent.Created,
          description: 'Created curriculum',
          attributes: row,
        });

        return toCurriculum(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  async findAll(window: ListWindow<'course' | 'curriculumSubjects'>): Promise<Page<Curriculum>> {
    const [rows, totals] = await Promise.all([
      this.database
        .select({ curriculum: getColumns(curricula), course: getColumns(courses) })
        .from(curricula)
        .innerJoin(courses, eq(curricula.courseId, courses.id))
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(curricula).where(window.where),
    ]);

    const placements = window.include.has('curriculumSubjects')
      ? await curriculumSubjectsByCurriculum(
          this.database,
          rows.map(({ curriculum }) => curriculum.id),
        )
      : undefined;

    return toPage(
      rows.map(({ curriculum, course }) =>
        toCurriculum(curriculum, {
          ...(window.include.has('course') && { course: toCourse(course) }),
          ...(placements && { curriculumSubjects: placements.get(curriculum.id) ?? [] }),
        }),
      ),
      defined(totals[0]).total,
      window,
    );
  }

  /** With its subjects and their requisites when `withSubjects`. */
  async findById(id: string, { withSubjects = false } = {}): Promise<Curriculum | null> {
    const [row] = await this.database.select().from(curricula).where(byId(id)).limit(1);
    if (!row) return null;

    return toCurriculum(
      row,
      withSubjects
        ? { curriculumSubjects: await loadCurriculumSubjects(this.database, inCurriculum(id)) }
        : {},
    );
  }

  /** Only a draft. Moving it to another course checks that course as on create. */
  async update({
    id,
    courseId,
    intakeSchoolYear,
  }: UpdateCurriculumInput): Promise<Curriculum | null> {
    try {
      return await this.database.transaction(async (tx) => {
        const current = await lockRow(tx, curricula, id);
        if (!current) return null;
        requireDraft(current);

        if (courseId !== undefined && courseId !== current.courseId) {
          await requireUsableCourse(tx, courseId);
        }

        const changes = { courseId, intakeSchoolYear };
        if (!hasChanges(changes)) return toCurriculum(current);

        const row = defined(
          (await tx.update(curricula).set(changes).where(byId(id)).returning())[0],
        );
        await this.record(tx, id, {
          event: auditEvent.Updated,
          description: 'Updated curriculum',
          old: current,
          attributes: row,
        });

        return toCurriculum(row);
      });
    } catch (error) {
      return rejectDuplicate(error);
    }
  }

  /**
   * A hard delete of a draft or proposed curriculum, with its subjects and
   * requisites. A published one is `curriculum-locked`. Returns whether it existed.
   */
  delete(id: string): Promise<boolean> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, curricula, id);
      if (!current) return false;

      if (current.status === 'published') {
        throw new RuleViolation(
          ruleCode.CurriculumLocked,
          'A published curriculum cannot be deleted.',
        );
      }

      await tx.delete(curricula).where(byId(id));
      await this.record(tx, id, {
        event: auditEvent.Deleted,
        description: 'Deleted curriculum',
        old: current,
      });
      return true;
    });
  }

  /** Draft to proposed (`curriculum-not-draft`), with at least one subject (`curriculum-empty`). */
  propose(id: string, userId: string): Promise<Curriculum | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, curricula, id);
      if (!current) return null;
      requireStatus(current, 'draft');

      if (!(await hasSubjects(tx, id))) {
        throw new RuleViolation(
          ruleCode.CurriculumEmpty,
          'Add at least one subject before proposing the curriculum.',
        );
      }

      return this.transition(tx, current, {
        changes: { status: 'proposed', proposedBy: userId },
        event: auditEvent.Proposed,
        description: 'Proposed curriculum',
      });
    });
  }

  /** Proposed to draft (`curriculum-not-proposed`). */
  returnToDraft(id: string): Promise<Curriculum | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, curricula, id);
      if (!current) return null;
      requireStatus(current, 'proposed');

      return this.transition(tx, current, {
        changes: { status: 'draft', proposedBy: null },
        event: auditEvent.ReturnedToDraft,
        description: 'Returned curriculum to draft',
      });
    });
  }

  /** Proposed to published (`curriculum-not-proposed`). It is locked from then on. */
  publish(id: string, userId: string): Promise<Curriculum | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, curricula, id);
      if (!current) return null;
      requireStatus(current, 'proposed');

      return this.transition(tx, current, {
        changes: { status: 'published', publishedBy: userId, publishedAt: new Date() },
        event: auditEvent.Published,
        description: 'Published curriculum',
      });
    });
  }

  private async transition(
    tx: Transaction,
    current: Row,
    {
      changes,
      event,
      description,
    }: {
      changes: Partial<Pick<Row, 'status' | 'proposedBy' | 'publishedBy' | 'publishedAt'>>;
      event: AuditEntry['event'];
      description: string;
    },
  ): Promise<Curriculum> {
    const row = defined(
      (await tx.update(curricula).set(changes).where(byId(current.id)).returning())[0],
    );
    await this.record(tx, current.id, { event, description, old: current, attributes: row });
    return toCurriculum(row);
  }
}
