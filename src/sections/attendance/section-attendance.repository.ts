import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, eq, getColumns, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.js';
import type { SectionRow } from '../section.mapper.js';
import type { SectionAttendanceAccess } from './attendance.policy.js';
import type { AttendanceDay, AttendanceSummary } from './entities/section-attendance.entity.js';
import { AuditService } from '../../audit-log/audit.service.js';
import { terms } from '../../database/schemas/catalog/term.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { attendanceRecords } from '../../database/schemas/sections/attendance-record.js';
import { sections } from '../../database/schemas/sections/section.js';
import { students } from '../../database/schemas/students/student.js';
import { users } from '../../database/schemas/users/user.js';
import { findLive } from '../../lib/catalog-lifecycle.js';
import { attendanceStatus, type AttendanceStatusEnum } from '../../lib/enums/attendance-status.js';
import { auditEvent } from '../../lib/enums/audit-event.js';
import { auditSubjectType } from '../../lib/enums/audit-subject-type.js';
import { enrollmentStatus } from '../../lib/enums/enrollment-status.js';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined } from '../../lib/utils.js';
import { validationException } from '../../lib/validation-errors.js';
import { isTaughtBy } from '../is-taught-by.js';
import { type AttendanceRow, type DayRow, toAttendanceDay } from './section-attendance.mapper.js';

type AttendanceValues = Pick<AttendanceRow, 'status' | 'remarks'>;

export type AttendanceInput = AttendanceValues & { enrollmentId: string };

/** Which day, who records it, and today's date at the school. Dates are YYYY-MM-DD. */
export type AttendanceTarget = {
  sectionId: string;
  date: string;
  recordedBy: string;
  today: string;
};

const ofStatus = (status: AttendanceStatusEnum) =>
  sql<number>`count(*) filter (where ${attendanceRecords.status} = ${status})`.mapWith(Number);

/** Only enrolled students, by name. */
const isEnrolledIn = (sectionId: string) =>
  and(eq(enrollments.sectionId, sectionId), eq(enrollments.status, enrollmentStatus.Enrolled));
const byName = [asc(users.name), asc(students.studentNumber)];

/**
 * Recording locks the section first, as enrolling and dropping do, so the roster
 * doesn't change meanwhile. A soft-deleted section is missing (`null`). Records are
 * never deleted: a dropped student's are kept, out of the roster.
 */
@Injectable()
export class SectionAttendanceRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  async findAccess(sectionId: string, userId: string): Promise<SectionAttendanceAccess | null> {
    const section = await this.findSection(sectionId);
    return section && { taught: await isTaughtBy(this.database, section, userId) };
  }

  async findDay(sectionId: string, date: string): Promise<AttendanceDay | null> {
    if (!(await this.findSection(sectionId))) return null;

    const [taken, roster] = await Promise.all([
      this.isTaken(this.database, sectionId, date),
      this.roster(this.database, sectionId, date),
    ]);
    return toAttendanceDay(sectionId, date, taken, roster);
  }

  async summarize(sectionId: string): Promise<AttendanceSummary | null> {
    if (!(await this.findSection(sectionId))) return null;

    const [taken, rows] = await Promise.all([
      this.database
        .selectDistinct({ date: attendanceRecords.attendedOn })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sectionId, sectionId))
        .orderBy(asc(attendanceRecords.attendedOn)),
      this.database
        .select({
          enrollmentId: enrollments.id,
          student: { id: students.id, studentNumber: students.studentNumber, name: users.name },
          present: ofStatus(attendanceStatus.Present),
          absent: ofStatus(attendanceStatus.Absent),
          late: ofStatus(attendanceStatus.Late),
          excused: ofStatus(attendanceStatus.Excused),
        })
        .from(enrollments)
        .innerJoin(students, eq(enrollments.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .leftJoin(attendanceRecords, eq(attendanceRecords.enrollmentId, enrollments.id))
        .where(isEnrolledIn(sectionId))
        .groupBy(enrollments.id, students.id, users.id)
        .orderBy(...byName),
    ]);
    return { sectionId, dates: taken.map(({ date }) => date), rows };
  }

  /** The whole roster the first time, then any part of it. Unchanged rows are skipped. */
  record(
    { sectionId, date, recordedBy, today }: AttendanceTarget,
    rows: AttendanceInput[],
  ): Promise<AttendanceDay | null> {
    return this.database.transaction(async (tx) => {
      const section = await findLive(tx, sections, sectionId);
      if (!section) return null;
      // Again under the lock: the section may have a new teacher since the policy's check.
      if (!(await isTaughtBy(tx, section, recordedBy))) throw new ForbiddenException();

      await this.requireClassDate(tx, section, date, today);
      const roster = await this.roster(tx, sectionId, date);
      const current = new Map(roster.map((row) => [row.enrollmentId, row]));
      this.requireEnrolled(rows, current);
      if (!(await this.isTaken(tx, sectionId, date))) this.requireComplete(rows, roster);

      const changed: (typeof attendanceRecords.$inferInsert)[] = [];
      const old: Record<string, AttendanceValues | null> = {};
      const attributes: Record<string, AttendanceValues> = {};
      for (const { enrollmentId, status, remarks } of rows) {
        const before = current.get(enrollmentId)?.record ?? null;
        if (before?.status === status && before.remarks === remarks) continue;

        changed.push({ enrollmentId, sectionId, attendedOn: date, status, remarks, recordedBy });
        old[enrollmentId] = before && { status: before.status, remarks: before.remarks };
        attributes[enrollmentId] = { status, remarks };
      }

      if (changed.length > 0) {
        await tx
          .insert(attendanceRecords)
          .values(changed)
          .onConflictDoUpdate({
            target: [attendanceRecords.enrollmentId, attendanceRecords.attendedOn],
            set: {
              status: sql`excluded.status`,
              remarks: sql`excluded.remarks`,
              recordedBy: sql`excluded.recorded_by`,
              updatedAt: sql`excluded.updated_at`,
            },
          });
        await this.audit.record(tx, {
          subject: { type: auditSubjectType.Section, id: sectionId },
          event: auditEvent.AttendanceRecorded,
          description: 'Recorded attendance',
          old,
          attributes,
          properties: { date },
        });
      }
      return toAttendanceDay(sectionId, date, true, await this.roster(tx, sectionId, date));
    });
  }

  private async findSection(id: string): Promise<SectionRow | null> {
    const [section] = await this.database
      .select()
      .from(sections)
      .where(and(eq(sections.id, id), notDeleted(sections)));
    return section ?? null;
  }

  /** Dropped students' records count too. */
  private async isTaken(
    database: Database | Transaction,
    sectionId: string,
    date: string,
  ): Promise<boolean> {
    const [row] = await database
      .select({ total: count() })
      .from(attendanceRecords)
      .where(
        and(eq(attendanceRecords.sectionId, sectionId), eq(attendanceRecords.attendedOn, date)),
      );
    return defined(row).total > 0;
  }

  private roster(
    database: Database | Transaction,
    sectionId: string,
    date: string,
  ): Promise<DayRow[]> {
    return database
      .select({
        enrollmentId: enrollments.id,
        student: { id: students.id, studentNumber: students.studentNumber, name: users.name },
        record: getColumns(attendanceRecords),
      })
      .from(enrollments)
      .innerJoin(students, eq(enrollments.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .leftJoin(
        attendanceRecords,
        and(
          eq(attendanceRecords.enrollmentId, enrollments.id),
          eq(attendanceRecords.attendedOn, date),
        ),
      )
      .where(isEnrolledIn(sectionId))
      .orderBy(...byName);
  }

  /** Any weekday, so make-up classes can be recorded. */
  private async requireClassDate(
    tx: Transaction,
    { termId }: SectionRow,
    date: string,
    today: string,
  ): Promise<void> {
    const [row] = await tx
      .select({ startsOn: terms.startsOn, endsOn: terms.endsOn })
      .from(terms)
      .where(eq(terms.id, termId));
    const { startsOn, endsOn } = defined(row);
    if (date < startsOn || date > endsOn) {
      throw validationException([
        { path: ['date'], message: "The date must fall within the section's term" },
      ]);
    }
    if (date > today) {
      throw validationException([{ path: ['date'], message: "The date can't be in the future" }]);
    }
  }

  private requireEnrolled(rows: AttendanceInput[], roster: ReadonlyMap<string, DayRow>): void {
    const issues = rows.flatMap(({ enrollmentId }, index) =>
      roster.has(enrollmentId)
        ? []
        : [
            {
              path: ['records', index, 'enrollmentId'],
              message: 'Not an enrolled student of this section',
            },
          ],
    );
    if (issues.length > 0) throw validationException(issues);
  }

  private requireComplete(rows: AttendanceInput[], roster: DayRow[]): void {
    const sent = new Set(rows.map(({ enrollmentId }) => enrollmentId));
    const missing = roster
      .map(({ enrollmentId }) => enrollmentId)
      .filter((enrollmentId) => !sent.has(enrollmentId));
    if (missing.length > 0) {
      throw new RuleViolation(
        ruleCode.AttendanceIncomplete,
        'The first attendance for a date must include every enrolled student.',
        { missing },
      );
    }
  }
}
