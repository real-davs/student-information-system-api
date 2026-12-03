import z from 'zod';

export const attendanceStatus = {
  Present: 'present',
  Absent: 'absent',
  Late: 'late',
  Excused: 'excused',
} as const;

export const AttendanceStatusEnum = z.enum(attendanceStatus);

export type AttendanceStatusEnum = z.infer<typeof AttendanceStatusEnum>;
