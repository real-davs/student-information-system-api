import type { attendanceRecords } from '../../database/schemas/sections/attendance-record.js';
import type { AttendanceDay, AttendanceMark } from './entities/section-attendance.entity.js';

export type AttendanceRow = typeof attendanceRecords.$inferSelect;

/** An enrolled student, with their mark for the date once there is one. */
export type DayRow = Pick<AttendanceMark, 'enrollmentId' | 'student'> & {
  record: AttendanceRow | null;
};

export const toAttendanceDay = (
  sectionId: string,
  date: string,
  taken: boolean,
  roster: DayRow[],
): AttendanceDay => ({
  sectionId,
  date,
  taken,
  rows: roster.map(({ enrollmentId, student, record }) => ({
    enrollmentId,
    student,
    status: record?.status ?? null,
    remarks: record?.remarks ?? null,
    recordedBy: record?.recordedBy ?? null,
    updatedAt: record?.updatedAt.toISOString() ?? null,
  })),
});
