import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns, type SQL } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { SectionSchedule } from '../sections/entities/section.entity.js';
import type { EnrollmentInclude } from './enrollments.list.js';
import type { Enrollment } from './entities/enrollment.entity.js';
import { AuditService } from '../audit-log/audit.service.js';
import { subjects } from '../database/schemas/catalog/subject.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { terms } from '../database/schemas/catalog/term.js';
import { enrollments } from '../database/schemas/enrollments/enrollment.js';
import { sections } from '../database/schemas/sections/section.js';
import { studentCurricula } from '../database/schemas/students/student-curriculum.js';
import { students } from '../database/schemas/students/student.js';
import { users } from '../database/schemas/users/user.js';
import { findLive } from '../lib/catalog-lifecycle.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { enrollmentStatus } from '../lib/enums/enrollment-status.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { lockRow } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { toSection } from '../sections/section.mapper.js';
import { schedulesBySection } from '../sections/sections.repository.js';
import { toStudent } from '../students/student.mapper.js';
import { toTerm } from '../terms/term.mapper.js';
import { type Candidate, requireEnrollable } from './enrollment-checks.js';
import { type EnrollmentRow, toEnrollment } from './enrollment.mapper.js';

export type EnrollInput = {
  studentId: string;
  sectionId: string;
  reason: string;
  enrolledBy: string;
};

/** What the caller may see: which rows, and whether the registrar's fields. */
export type EnrollmentAccess = { scope: SQL | undefined; staff: boolean };

const STAFF: EnrollmentAccess = { scope: undefined, staff: true };

/** There is no delete: a drop keeps the row. */
@Injectable()
export class EnrollmentsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private get privacyNoticeVersion(): string {
    return this.config.getOrThrow<string>('app.privacyNoticeVersion');
  }

  private select(database: Database | Transaction) {
    return database
      .select({
        enrollment: getColumns(enrollments),
        student: getColumns(students),
        account: { name: users.name, email: users.email },
        currentCurriculumId: studentCurricula.curriculumId,
        section: getColumns(sections),
        subject: { code: subjects.code, title: subjects.title },
        term: getColumns(terms),
      })
      .from(enrollments)
      .innerJoin(students, eq(enrollments.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(sections, eq(enrollments.sectionId, sections.id))
      .innerJoin(subjects, eq(sections.subjectId, subjects.id))
      .innerJoin(terms, eq(enrollments.termId, terms.id))
      .leftJoin(teachers, eq(sections.teacherId, teachers.id))
      .leftJoin(
        studentCurricula,
        and(eq(studentCurricula.studentId, students.id), eq(studentCurricula.isCurrent, true)),
      );
  }

  /** A soft-deleted section is left out, as other includes do. */
  private map(
    row: Awaited<ReturnType<EnrollmentsRepository['select']>>[number],
    schedules: SectionSchedule[],
    include: ReadonlySet<EnrollmentInclude>,
    staff: boolean,
  ): Enrollment {
    const { enrollment, student, account, section, subject, term } = row;
    return toEnrollment(
      enrollment,
      {
        studentNumber: student.studentNumber,
        studentName: account.name,
        sectionCode: section.code,
        subjectCode: subject.code,
        subjectTitle: subject.title,
      },
      staff,
      {
        ...(include.has('student') && {
          student: toStudent(student, account, row.currentCurriculumId, this.privacyNoticeVersion),
        }),
        ...(include.has('section') &&
          section.deletedAt === null && { section: toSection(section, schedules) }),
        ...(include.has('term') && { term: toTerm(term) }),
      },
    );
  }

  async findAll(
    window: ListWindow<EnrollmentInclude>,
    { scope, staff }: EnrollmentAccess = STAFF,
  ): Promise<Page<Enrollment>> {
    const where = and(scope, window.where);
    const [rows, totals] = await Promise.all([
      this.select(this.database)
        .where(where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      // The joins the scope needs.
      this.database
        .select({ total: count() })
        .from(enrollments)
        .innerJoin(students, eq(enrollments.studentId, students.id))
        .innerJoin(sections, eq(enrollments.sectionId, sections.id))
        .leftJoin(teachers, eq(sections.teacherId, teachers.id))
        .where(where),
    ]);
    const schedules = window.include.has('section')
      ? await schedulesBySection(this.database, [...new Set(rows.map((row) => row.section.id))])
      : new Map<string, SectionSchedule[]>();

    return toPage(
      rows.map((row) => this.map(row, schedules.get(row.section.id) ?? [], window.include, staff)),
      defined(totals[0]).total,
      window,
    );
  }

  /** `null` when missing, or outside the caller's scope. */
  async findById(
    id: string,
    include: ReadonlySet<EnrollmentInclude> = new Set(),
    { scope, staff }: EnrollmentAccess = STAFF,
  ): Promise<Enrollment | null> {
    const [row] = await this.select(this.database)
      .where(and(eq(enrollments.id, id), scope))
      .limit(1);
    if (!row) return null;

    const schedules = include.has('section')
      ? await schedulesBySection(this.database, [row.section.id])
      : undefined;
    return this.map(row, schedules?.get(row.section.id) ?? [], include, staff);
  }

  /**
   * Seats the student, or brings back the seat they dropped in this section, once
   * the guards and all seven checks pass.
   */
  enroll({ studentId, sectionId, reason, enrolledBy }: EnrollInput): Promise<Enrollment> {
    return this.database.transaction(async (tx) => {
      const candidate = await this.lockCandidate(tx, studentId, sectionId);
      await requireEnrollable(tx, candidate);

      const [dropped] = await tx
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.studentId, studentId), eq(enrollments.sectionId, sectionId)));
      const seat = { status: enrollmentStatus.Enrolled, droppedAt: null, reason, enrolledBy };
      const row = defined(
        (
          await (dropped
            ? tx.update(enrollments).set(seat).where(eq(enrollments.id, dropped.id)).returning()
            : tx
                .insert(enrollments)
                .values({ studentId, sectionId, termId: candidate.term.id, ...seat })
                .returning())
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Enrollment, id: row.id },
        event: dropped ? auditEvent.ReEnrolled : auditEvent.Enrolled,
        description: dropped ? 'Re-enrolled student' : 'Enrolled student',
        ...(dropped && { old: dropped }),
        attributes: row,
        properties: this.properties(row),
      });
      return this.reload(tx, row.id);
    });
  }

  /** Frees the seat and keeps the row. `null` when missing. */
  drop(id: string, reason: string): Promise<Enrollment | null> {
    return this.database.transaction(async (tx) => {
      const [key] = await tx
        .select({ studentId: enrollments.studentId, sectionId: enrollments.sectionId })
        .from(enrollments)
        .where(eq(enrollments.id, id));
      if (!key) return null;

      // The order enrolling takes them.
      await lockRow(tx, students, key.studentId);
      const section = defined(await lockRow(tx, sections, key.sectionId));
      const current = defined(await lockRow(tx, enrollments, id));
      if (current.status === enrollmentStatus.Dropped) {
        throw new RuleViolation(ruleCode.AlreadyDropped, 'The enrollment is already dropped.');
      }
      if (section.gradesSubmittedAt !== null) {
        throw new RuleViolation(
          ruleCode.GradesLocked,
          "The section's grades are submitted. Unlock them before dropping a student.",
        );
      }

      const row = defined(
        (
          await tx
            .update(enrollments)
            .set({ status: enrollmentStatus.Dropped, droppedAt: new Date(), reason })
            .where(eq(enrollments.id, id))
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Enrollment, id },
        event: auditEvent.Dropped,
        description: 'Dropped enrollment',
        old: current,
        attributes: row,
        properties: this.properties(row),
      });
      return this.reload(tx, id);
    });
  }

  /**
   * Locks what the checks read: the student, then (shared) their account and the
   * term, then the section. Always in this order. A missing student, or a missing
   * or deleted section, is a validation error.
   */
  private async lockCandidate(
    tx: Transaction,
    studentId: string,
    sectionId: string,
  ): Promise<Candidate> {
    const noSection = () =>
      validationException([{ path: ['sectionId'], message: 'No such section' }]);

    // A section's term never changes, so reading it needs no lock.
    const [unlocked] = await tx
      .select({ termId: sections.termId })
      .from(sections)
      .where(eq(sections.id, sectionId));
    const student = await lockRow(tx, students, studentId);
    if (!student) {
      throw validationException([{ path: ['studentId'], message: 'No such student' }]);
    }
    if (!unlocked) throw noSection();

    const [account] = await tx
      .select({ deactivatedAt: users.deactivatedAt })
      .from(users)
      .where(eq(users.id, student.userId))
      .for('share');
    // Before the section, the order deleting a term takes them.
    const [term] = await tx.select().from(terms).where(eq(terms.id, unlocked.termId)).for('share');
    const section = await findLive(tx, sections, sectionId);
    if (!section) throw noSection();

    return {
      student,
      account: defined(account),
      section,
      term: defined(term),
      privacyNoticeVersion: this.privacyNoticeVersion,
    };
  }

  /** On every entry, whatever the write changed. */
  private properties({ studentId, sectionId, termId, reason }: EnrollmentRow) {
    return { studentId, sectionId, termId, reason };
  }

  private async reload(tx: Transaction, id: string): Promise<Enrollment> {
    const [row] = await this.select(tx).where(eq(enrollments.id, id)).limit(1);
    return this.map(defined(row), [], new Set(), true);
  }
}
