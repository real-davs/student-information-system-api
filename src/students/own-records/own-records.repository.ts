import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, getColumns, inArray, type SQL } from 'drizzle-orm';
import type { Database } from '../../database/database.js';
import type { GradeRemarksEnum } from '../../lib/enums/grade-remarks.js';
import type {
  OwnAttendance,
  OwnCurriculum,
  OwnGrade,
  OwnScheduledClass,
} from './entities/own-records.entity.js';
import {
  inCurriculum,
  loadCurriculumSubjects,
} from '../../curricula/subjects/curriculum-subjects.query.js';
import { subjects } from '../../database/schemas/catalog/subject.js';
import { teachers } from '../../database/schemas/catalog/teacher.js';
import { terms } from '../../database/schemas/catalog/term.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { grades } from '../../database/schemas/enrollments/grade.js';
import { attendanceRecords } from '../../database/schemas/sections/attendance-record.js';
import { sections } from '../../database/schemas/sections/section.js';
import { attendanceStatus, type AttendanceStatusEnum } from '../../lib/enums/attendance-status.js';
import { enrollmentStatus } from '../../lib/enums/enrollment-status.js';
import { notDeleted } from '../../lib/lifecycle.js';
import { defined, fullName } from '../../lib/utils.js';
import { schedulesBySection } from '../../sections/sections.repository.js';
import { toTerm } from '../../terms/term.mapper.js';
import { progressOf, visibleGrade } from './own-records.mapper.js';

/** One student's own classes: enrolled ones only, newest term first. */
@Injectable()
export class OwnRecordsRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  /** A deleted section is left out: it no longer meets. */
  async findSchedule(studentId: string, termId?: string): Promise<OwnScheduledClass[]> {
    const rows = await this.classes(
      studentId,
      and(notDeleted(sections), termId === undefined ? undefined : eq(terms.id, termId)),
    );
    const schedules = await schedulesBySection(
      this.database,
      rows.map(({ section }) => section.id),
    );
    return rows.map((row) => ({
      ...this.toClass(row),
      teacherName: row.teacher && fullName(row.teacher),
      schedules: defined(schedules.get(row.section.id)),
    }));
  }

  async findGrades(studentId: string): Promise<OwnGrade[]> {
    return (await this.classes(studentId)).map((row) => ({
      ...this.toClass(row),
      submittedAt: row.section.gradesSubmittedAt?.toISOString() ?? null,
      ...visibleGrade(row.section.gradesSubmittedAt, row.grade),
    }));
  }

  async findAttendance(studentId: string): Promise<OwnAttendance[]> {
    const rows = await this.classes(studentId);
    if (rows.length === 0) return [];

    const records = await this.database
      .select({
        enrollmentId: attendanceRecords.enrollmentId,
        date: attendanceRecords.attendedOn,
        status: attendanceRecords.status,
      })
      .from(attendanceRecords)
      .where(
        inArray(
          attendanceRecords.enrollmentId,
          rows.map(({ enrollmentId }) => enrollmentId),
        ),
      )
      .orderBy(asc(attendanceRecords.attendedOn));

    return rows.map((row) => {
      const days = records
        .filter(({ enrollmentId }) => enrollmentId === row.enrollmentId)
        .map(({ date, status }) => ({ date, status }));
      const total = (wanted: AttendanceStatusEnum) =>
        days.filter(({ status }) => status === wanted).length;

      return {
        ...this.toClass(row),
        present: total(attendanceStatus.Present),
        absent: total(attendanceStatus.Absent),
        late: total(attendanceStatus.Late),
        excused: total(attendanceStatus.Excused),
        days,
      };
    });
  }

  async findCurriculum(studentId: string, curriculumId: string): Promise<OwnCurriculum> {
    const [placements, rows] = await Promise.all([
      loadCurriculumSubjects(this.database, inCurriculum(curriculumId)),
      this.classes(studentId),
    ]);
    const seats = new Map<string, (GradeRemarksEnum | null)[]>();
    for (const { section, grade } of rows) {
      seats.set(section.subjectId, [
        ...(seats.get(section.subjectId) ?? []),
        visibleGrade(section.gradesSubmittedAt, grade).remarks,
      ]);
    }

    return {
      curriculumId,
      subjects: placements.map((placement) => ({
        ...placement,
        progress: progressOf(seats.get(placement.subjectId) ?? []),
      })),
    };
  }

  private classes(studentId: string, where?: SQL) {
    return this.database
      .select({
        enrollmentId: enrollments.id,
        section: getColumns(sections),
        subject: { code: subjects.code, title: subjects.title },
        term: getColumns(terms),
        teacher: {
          firstName: teachers.firstName,
          middleName: teachers.middleName,
          lastName: teachers.lastName,
          suffix: teachers.suffix,
        },
        grade: { grade: grades.grade, remarks: grades.remarks },
      })
      .from(enrollments)
      .innerJoin(sections, eq(enrollments.sectionId, sections.id))
      .innerJoin(subjects, eq(sections.subjectId, subjects.id))
      .innerJoin(terms, eq(enrollments.termId, terms.id))
      .leftJoin(teachers, eq(sections.teacherId, teachers.id))
      .leftJoin(grades, eq(grades.enrollmentId, enrollments.id))
      .where(
        and(
          eq(enrollments.studentId, studentId),
          eq(enrollments.status, enrollmentStatus.Enrolled),
          where,
        ),
      )
      .orderBy(desc(terms.startsOn), asc(subjects.code), asc(enrollments.id));
  }

  private toClass({
    enrollmentId,
    section,
    subject,
    term,
  }: Awaited<ReturnType<OwnRecordsRepository['classes']>>[number]) {
    return {
      enrollmentId,
      sectionId: section.id,
      sectionCode: section.code,
      subjectCode: subject.code,
      subjectTitle: subject.title,
      term: toTerm(term),
    };
  }
}
