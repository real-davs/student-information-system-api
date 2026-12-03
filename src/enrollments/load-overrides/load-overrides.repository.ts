import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { LoadOverride } from './entities/load-override.entity.js';
import type { LoadOverrideInclude } from './load-overrides.list.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { terms } from '../../database/schemas/catalog/term.js';
import { loadOverrides } from '../../database/schemas/enrollments/load-override.js';
import { studentCurricula } from '../../database/schemas/students/student-curriculum.js';
import { students } from '../../database/schemas/students/student.js';
import { users } from '../../database/schemas/users/user.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { lockRow } from '../../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../../lib/list-query.js';
import { defined, isUniqueViolation } from '../../lib/utils.js';
import { validationException } from '../../lib/validation-errors.js';
import { toStudent } from '../../students/student.mapper.js';
import { requireTerm } from '../../terms/term-reference.js';
import { toTerm } from '../../terms/term.mapper.js';
import { toLoadOverride } from './load-override.mapper.js';

export type CreateLoadOverrideInput = Pick<
  LoadOverride,
  'studentId' | 'termId' | 'unitLimit' | 'reason' | 'approvedBy'
>;

export type UpdateLoadOverrideInput = Pick<
  LoadOverride,
  'id' | 'unitLimit' | 'reason' | 'approvedBy'
>;

/**
 * Writes lock the student first, as enrolling does, so a limit doesn't change
 * while an enrollment is judged by it. There is no delete.
 */
@Injectable()
export class LoadOverridesRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private select() {
    return this.database
      .select({
        override: getColumns(loadOverrides),
        student: getColumns(students),
        account: { name: users.name, email: users.email },
        currentCurriculumId: studentCurricula.curriculumId,
        term: getColumns(terms),
      })
      .from(loadOverrides)
      .innerJoin(students, eq(loadOverrides.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(terms, eq(loadOverrides.termId, terms.id))
      .leftJoin(
        studentCurricula,
        and(eq(studentCurricula.studentId, students.id), eq(studentCurricula.isCurrent, true)),
      );
  }

  private map(
    row: Awaited<ReturnType<LoadOverridesRepository['select']>>[number],
    include: ReadonlySet<LoadOverrideInclude>,
  ): LoadOverride {
    return toLoadOverride(row.override, {
      ...(include.has('student') && {
        student: toStudent(
          row.student,
          row.account,
          row.currentCurriculumId,
          this.config.getOrThrow<string>('app.privacyNoticeVersion'),
        ),
      }),
      ...(include.has('term') && { term: toTerm(row.term) }),
    });
  }

  async findAll(window: ListWindow<LoadOverrideInclude>): Promise<Page<LoadOverride>> {
    const [rows, totals] = await Promise.all([
      this.select()
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database.select({ total: count() }).from(loadOverrides).where(window.where),
    ]);

    return toPage(
      rows.map((row) => this.map(row, window.include)),
      defined(totals[0]).total,
      window,
    );
  }

  async findById(
    id: string,
    include: ReadonlySet<LoadOverrideInclude> = new Set(),
  ): Promise<LoadOverride | null> {
    const [row] = await this.select().where(eq(loadOverrides.id, id)).limit(1);
    return row ? this.map(row, include) : null;
  }

  /** One per student and term: a second one is a 409. */
  async create(input: CreateLoadOverrideInput): Promise<LoadOverride> {
    const { studentId, termId, unitLimit, reason, approvedBy } = input;
    try {
      return await this.database.transaction(async (tx) => {
        if (!(await lockRow(tx, students, studentId))) {
          throw validationException([{ path: ['studentId'], message: 'No such student' }]);
        }
        await requireTerm(tx, termId);

        const row = defined(
          (
            await tx
              .insert(loadOverrides)
              .values({ studentId, termId, unitLimit, reason, approvedBy })
              .returning()
          )[0],
        );
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.LoadOverride, id: row.id },
          event: auditEvent.Created,
          description: 'Created load override',
          attributes: row,
        });
        return toLoadOverride(row);
      });
    } catch (error) {
      if (isUniqueViolation(error, 'load_overrides_student_id_term_id_key')) {
        throw new ConflictException(
          'The student already has a load override for this term. Update it instead.',
        );
      }
      throw error;
    }
  }

  /** `null` when missing. */
  update({
    id,
    unitLimit,
    reason,
    approvedBy,
  }: UpdateLoadOverrideInput): Promise<LoadOverride | null> {
    return this.database.transaction(async (tx) => {
      const [key] = await tx
        .select({ studentId: loadOverrides.studentId })
        .from(loadOverrides)
        .where(eq(loadOverrides.id, id));
      if (!key) return null;

      await lockRow(tx, students, key.studentId);
      const current = defined(await lockRow(tx, loadOverrides, id));
      const row = defined(
        (
          await tx
            .update(loadOverrides)
            .set({ unitLimit, reason, approvedBy })
            .where(eq(loadOverrides.id, id))
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.LoadOverride, id },
        event: auditEvent.Updated,
        description: 'Updated load override',
        old: current,
        attributes: row,
      });
      return toLoadOverride(row);
    });
  }
}
