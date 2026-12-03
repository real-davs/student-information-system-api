import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, getColumns, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { SectionRow } from '../section.mapper.js';
import type { SectionGrades } from './entities/section-grades.entity.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { grades } from '../../database/schemas/enrollments/grade.js';
import { sections } from '../../database/schemas/sections/section.js';
import { students } from '../../database/schemas/students/student.js';
import { users } from '../../database/schemas/users/user.js';
import { findLive } from '../../lib/catalog-lifecycle.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { enrollmentStatus } from '../../lib/enums/enrollment-status.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined } from '../../lib/utils.js';
import { validationException } from '../../lib/validation-errors.js';
import { isTaughtBy } from '../is-taught-by.js';
import { type GradeScale, remarksFor } from './grade-scale.js';
import { type GradeRow, type RosterRow, toSectionGrades } from './section-grades.mapper.js';

/** A null grade is an incomplete. */
export type GradeInput = { enrollmentId: string; grade: string | null };

type GradeValues = Pick<GradeRow, 'grade' | 'remarks'>;

/**
 * Every write locks the section first, as enrolling and dropping do, so neither the
 * roster nor the grade lock changes meanwhile. A soft-deleted section is missing
 * (`null`). Grades are never deleted.
 */
@Injectable()
export class SectionGradesRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private get scale(): GradeScale {
    return this.config.getOrThrow<GradeScale>('grades');
  }

  async findAccess(sectionId: string, userId: string): Promise<{ taught: boolean } | null> {
    const section = await this.findSection(sectionId);
    return section && { taught: await isTaughtBy(this.database, section, userId) };
  }

  async findBySection(sectionId: string): Promise<SectionGrades | null> {
    const section = await this.findSection(sectionId);
    return section && toSectionGrades(section, await this.roster(this.database, sectionId));
  }

  /** Any part of the roster. Rows that change nothing are skipped. */
  save(sectionId: string, rows: GradeInput[], encodedBy: string): Promise<SectionGrades | null> {
    return this.database.transaction(async (tx) => {
      const section = await findLive(tx, sections, sectionId);
      if (!section) return null;
      await this.requireTaughtBy(tx, section, encodedBy);
      if (section.gradesSubmittedAt !== null) {
        throw new RuleViolation(
          ruleCode.GradesLocked,
          "The section's grades are submitted. The registrar must unlock them first.",
        );
      }

      const current = new Map(
        (await this.roster(tx, sectionId)).map((row) => [row.enrollmentId, row]),
      );
      this.requireValid(rows, current);

      const changed: (typeof grades.$inferInsert)[] = [];
      const old: Record<string, GradeValues | null> = {};
      const attributes: Record<string, GradeValues> = {};
      for (const { enrollmentId, grade } of rows) {
        const before = current.get(enrollmentId)?.grade ?? null;
        const remarks = remarksFor(this.scale, grade);
        if (before?.grade === grade && before.remarks === remarks) continue;

        changed.push({ enrollmentId, grade, remarks, encodedBy });
        old[enrollmentId] = before && { grade: before.grade, remarks: before.remarks };
        attributes[enrollmentId] = { grade, remarks };
      }

      if (changed.length > 0) {
        await tx
          .insert(grades)
          .values(changed)
          .onConflictDoUpdate({
            target: grades.enrollmentId,
            set: {
              grade: sql`excluded.grade`,
              remarks: sql`excluded.remarks`,
              encodedBy: sql`excluded.encoded_by`,
              updatedAt: sql`excluded.updated_at`,
            },
          });
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Section, id: sectionId },
          event: auditEvent.GradesSaved,
          description: 'Saved section grades',
          old,
          attributes,
        });
      }
      return toSectionGrades(section, await this.roster(tx, sectionId));
    });
  }

  /** Locks the grades, once every enrolled student has a grade or an incomplete. */
  submit(sectionId: string, submittedBy: string): Promise<SectionGrades | null> {
    return this.database.transaction(async (tx) => {
      const section = await findLive(tx, sections, sectionId);
      if (!section) return null;
      await this.requireTaughtBy(tx, section, submittedBy);
      if (section.gradesSubmittedAt !== null) {
        throw new RuleViolation(
          ruleCode.GradesLocked,
          "The section's grades are already submitted.",
        );
      }

      const roster = await this.roster(tx, sectionId);
      const missing = roster.filter(({ grade }) => grade === null);
      if (missing.length > 0) {
        throw new RuleViolation(
          ruleCode.GradesMissing,
          'Every enrolled student needs a grade or an incomplete first.',
          { missing: missing.map(({ enrollmentId }) => enrollmentId) },
        );
      }

      const row = await this.setSubmittedAt(tx, sectionId, new Date());
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Section, id: sectionId },
        event: auditEvent.GradesSubmitted,
        description: 'Submitted section grades',
        old: { gradesSubmittedAt: section.gradesSubmittedAt },
        attributes: { gradesSubmittedAt: row.gradesSubmittedAt },
      });
      return toSectionGrades(row, roster);
    });
  }

  /** Unlocking grades that aren't submitted changes nothing, and logs nothing. */
  unlock(sectionId: string, reason: string): Promise<SectionGrades | null> {
    return this.database.transaction(async (tx) => {
      const section = await findLive(tx, sections, sectionId);
      if (!section) return null;
      const roster = await this.roster(tx, sectionId);
      if (section.gradesSubmittedAt === null) return toSectionGrades(section, roster);

      const row = await this.setSubmittedAt(tx, sectionId, null);
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Section, id: sectionId },
        event: auditEvent.GradesUnlocked,
        description: 'Unlocked section grades',
        old: { gradesSubmittedAt: section.gradesSubmittedAt },
        attributes: { gradesSubmittedAt: row.gradesSubmittedAt },
        properties: { reason },
      });
      return toSectionGrades(row, roster);
    });
  }

  private async findSection(id: string): Promise<SectionRow | null> {
    const [section] = await this.database
      .select()
      .from(sections)
      .where(and(eq(sections.id, id), notDeleted(sections)));
    return section ?? null;
  }

  /** The enrolled students, by name. */
  private roster(database: Database | Transaction, sectionId: string): Promise<RosterRow[]> {
    return database
      .select({
        enrollmentId: enrollments.id,
        student: { id: students.id, studentNumber: students.studentNumber, name: users.name },
        grade: getColumns(grades),
      })
      .from(enrollments)
      .innerJoin(students, eq(enrollments.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .leftJoin(grades, eq(grades.enrollmentId, enrollments.id))
      .where(
        and(
          eq(enrollments.sectionId, sectionId),
          eq(enrollments.status, enrollmentStatus.Enrolled),
        ),
      )
      .orderBy(asc(users.name), asc(students.studentNumber));
  }

  /** Again under the lock: the section may have a new teacher since the policy's check. */
  private async requireTaughtBy(tx: Transaction, section: SectionRow, userId: string) {
    if (!(await isTaughtBy(tx, section, userId))) throw new ForbiddenException();
  }

  private requireValid(rows: GradeInput[], roster: ReadonlyMap<string, RosterRow>): void {
    const { allowed } = this.scale;
    const issues = rows.flatMap(({ enrollmentId, grade }, index) => [
      ...(roster.has(enrollmentId)
        ? []
        : [
            {
              path: ['grades', index, 'enrollmentId'],
              message: 'Not an enrolled student of this section',
            },
          ]),
      ...(grade === null || allowed.includes(grade)
        ? []
        : [
            {
              path: ['grades', index, 'grade'],
              message: `Must be one of: ${allowed.join(', ')}`,
            },
          ]),
    ]);
    if (issues.length > 0) throw validationException(issues);
  }

  private async setSubmittedAt(tx: Transaction, id: string, gradesSubmittedAt: Date | null) {
    const [row] = await tx
      .update(sections)
      .set({ gradesSubmittedAt })
      .where(eq(sections.id, id))
      .returning();
    return defined(row);
  }
}
