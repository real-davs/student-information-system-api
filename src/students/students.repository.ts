import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getColumns, type SQL } from 'drizzle-orm';
import type { Database, Transaction } from '../database/database.js';
import type { Student } from './entities/student.entity.js';
import type { StudentInclude } from './students.list.js';
import { AuditService } from '../audit-log/audit.service.js';
import { toCourse } from '../courses/course.mapper.js';
import { courses } from '../database/schemas/catalog/course.js';
import { curricula } from '../database/schemas/catalog/curriculum.js';
import { studentCurricula } from '../database/schemas/students/student-curriculum.js';
import { students } from '../database/schemas/students/student.js';
import { users } from '../database/schemas/users/user.js';
import { auditEvent } from '../lib/enums/audit-event.js';
import { auditSubjectType } from '../lib/enums/audit-subject-type.js';
import { curriculumStatus } from '../lib/enums/curriculum-status.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import { type StudentStatusEnum } from '../lib/enums/student-status.js';
import { type YearLevelEnum } from '../lib/enums/year-level.js';
import { lockRow } from '../lib/lifecycle.js';
import { type ListWindow, offsetOf, type Page, toPage } from '../lib/list-query.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined, hasChanges } from '../lib/utils.js';
import { validationException } from '../lib/validation-errors.js';
import { nextStudentNumber } from './student-number.js';
import { type StudentAccount, type StudentRow, toStudent } from './student.mapper.js';

export type CreateStudentInput = {
  userId: string;
  applicantId: string;
  courseId: string;
  /** The intake school year, which also numbers the student. */
  admissionSchoolYear: number;
  /** The published curriculum for the course and intake year. */
  curriculumId: string;
  /** Who admitted the student. */
  assignedBy: string | null;
};

export type UpdateStudentInput = {
  id: string;
  yearLevel?: YearLevelEnum | undefined;
  status?: StudentStatusEnum | undefined;
};

export type ChangeCurriculumInput = {
  id: string;
  curriculumId: string;
  reason: string;
  assignedBy: string;
};

const account = { name: users.name, email: users.email };

const isCurrentOf = and(
  eq(studentCurricula.studentId, students.id),
  eq(studentCurricula.isCurrent, true),
);

const currentCurriculumOf = async (tx: Transaction, studentId: string) =>
  (
    await tx
      .select({ id: studentCurricula.id, curriculumId: studentCurricula.curriculumId })
      .from(studentCurricula)
      .where(and(eq(studentCurricula.studentId, studentId), eq(studentCurricula.isCurrent, true)))
  )[0];

/**
 * Creates a student, with the next student number and their first curriculum
 * (no reason), for the admitting decision. It must run inside that decision's
 * transaction (the number generator refuses otherwise), which also writes the
 * `admitted` entry. Returns the new row.
 */
export const insertStudent = async (
  tx: Transaction,
  audit: AuditService,
  input: CreateStudentInput,
): Promise<StudentRow> => {
  const studentNumber = await nextStudentNumber(tx, input.admissionSchoolYear);
  const row = defined(
    (
      await tx
        .insert(students)
        .values({
          userId: input.userId,
          applicantId: input.applicantId,
          studentNumber,
          courseId: input.courseId,
          admissionSchoolYear: input.admissionSchoolYear,
        })
        .returning()
    )[0],
  );
  await tx.insert(studentCurricula).values({
    studentId: row.id,
    curriculumId: input.curriculumId,
    isCurrent: true,
    assignedBy: input.assignedBy,
    reason: null,
  });

  await audit.record(tx, {
    subject: { type: auditSubjectType.Student, id: row.id },
    event: auditEvent.Created,
    description: 'Created student',
    attributes: { ...row, curriculumId: input.curriculumId },
  });
  return row;
};

@Injectable()
export class StudentsRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  /** The current privacy notice version, which `hasCurrentConsent` compares with. */
  get privacyNoticeVersion(): string {
    return this.config.getOrThrow<string>('app.privacyNoticeVersion');
  }

  private select(database: Database | Transaction) {
    return database
      .select({
        student: getColumns(students),
        account,
        currentCurriculumId: studentCurricula.curriculumId,
        course: getColumns(courses),
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(courses, eq(students.courseId, courses.id))
      .leftJoin(studentCurricula, isCurrentOf);
  }

  private map(
    row: {
      student: StudentRow;
      account: StudentAccount;
      currentCurriculumId: string | null;
      course: typeof courses.$inferSelect;
    },
    include: ReadonlySet<StudentInclude> = new Set(),
  ): Student {
    return {
      ...toStudent(row.student, row.account, row.currentCurriculumId, this.privacyNoticeVersion),
      // A soft-deleted course is left out, as other includes do.
      ...(include.has('course') &&
        row.course.deletedAt === null && { course: toCourse(row.course) }),
    };
  }

  async findAll(window: ListWindow<StudentInclude>): Promise<Page<Student>> {
    const [rows, totals] = await Promise.all([
      this.select(this.database)
        .where(window.where)
        .orderBy(...window.orderBy)
        .limit(window.perPage)
        .offset(offsetOf(window)),
      this.database
        .select({ total: count() })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .where(window.where),
    ]);

    return toPage(
      rows.map((row) => this.map(row, window.include)),
      defined(totals[0]).total,
      window,
    );
  }

  findById(id: string): Promise<Student | null> {
    return this.findOne(this.database, eq(students.id, id));
  }

  /** The caller's own record, for `GET /students/me`. */
  findByUserId(userId: string): Promise<Student | null> {
    return this.findOne(this.database, eq(students.userId, userId));
  }

  /** Year level and status only. `null` when missing. */
  async update({ id, yearLevel, status }: UpdateStudentInput): Promise<Student | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, students, id);
      if (!current) return null;

      const changes = { yearLevel, status };
      if (hasChanges(changes)) {
        const row = defined(
          (await tx.update(students).set(changes).where(eq(students.id, id)).returning())[0],
        );
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Student, id },
          event: auditEvent.Updated,
          description: 'Updated student',
          old: current,
          attributes: row,
        });
      }

      return this.findOne(tx, eq(students.id, id));
    });
  }

  /**
   * Moves the student to another published curriculum of their own course. The
   * previous row stays as history, no longer current. The student's row is
   * locked first, so two changes can't both leave a current row. A curriculum
   * that is missing, of another course, unpublished or already current is a 422
   * on `curriculumId`. `null` when the student is missing.
   */
  async changeCurriculum({
    id,
    curriculumId,
    reason,
    assignedBy,
  }: ChangeCurriculumInput): Promise<Student | null> {
    return this.database.transaction(async (tx) => {
      const student = await lockRow(tx, students, id);
      if (!student) return null;

      const [curriculum] = await tx
        .select({ courseId: curricula.courseId, status: curricula.status })
        .from(curricula)
        .where(eq(curricula.id, curriculumId));
      const previous = await currentCurriculumOf(tx, id);

      const refuse = (message: string) =>
        validationException([{ path: ['curriculumId'], message }]);
      if (!curriculum) throw refuse('No such curriculum');
      if (curriculum.courseId !== student.courseId) {
        throw refuse("The curriculum must be for the student's course");
      }
      if (curriculum.status !== curriculumStatus.Published) {
        throw refuse('The curriculum must be published');
      }
      if (previous?.curriculumId === curriculumId) {
        throw refuse("The curriculum is already the student's current one");
      }

      if (previous) {
        await tx
          .update(studentCurricula)
          .set({ isCurrent: false })
          .where(eq(studentCurricula.id, previous.id));
      }
      await tx
        .insert(studentCurricula)
        .values({ studentId: id, curriculumId, isCurrent: true, assignedBy, reason });

      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Student, id },
        event: auditEvent.CurriculumChanged,
        description: 'Changed curriculum',
        old: { curriculumId: previous?.curriculumId ?? null },
        attributes: { curriculumId },
        properties: { reason },
      });

      return this.findOne(tx, eq(students.id, id));
    });
  }

  /**
   * Records consent for `version`, which the caller has checked is current.
   * Once per version: `consent-already-recorded` when it is already recorded.
   * `null` when the student is missing.
   */
  async recordConsent(id: string, version: string): Promise<Student | null> {
    return this.database.transaction(async (tx) => {
      const current = await lockRow(tx, students, id);
      if (!current) return null;
      if (current.consentVersion === version) {
        throw new RuleViolation(
          ruleCode.ConsentAlreadyRecorded,
          "The student's consent to this privacy notice is already recorded.",
        );
      }

      const row = defined(
        (
          await tx
            .update(students)
            .set({ consentGivenAt: new Date(), consentVersion: version })
            .where(eq(students.id, id))
            .returning()
        )[0],
      );
      await this.audit.record(tx, {
        subject: { type: auditSubjectType.Student, id },
        event: auditEvent.ConsentRecorded,
        description: 'Recorded consent',
        old: { consentGivenAt: current.consentGivenAt, consentVersion: current.consentVersion },
        attributes: { consentGivenAt: row.consentGivenAt, consentVersion: row.consentVersion },
      });

      return this.findOne(tx, eq(students.id, id));
    });
  }

  private async findOne(database: Database | Transaction, where: SQL): Promise<Student | null> {
    const [row] = await this.select(database).where(where).limit(1);
    return row ? this.map(row) : null;
  }
}
