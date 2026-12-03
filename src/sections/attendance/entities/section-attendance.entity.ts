import z from 'zod';
import { AttendanceStatusEnum } from '../../../lib/enums/attendance-status.js';

const rosterStudent = z.object({
  enrollmentId: z.uuid(),
  student: z.object({ id: z.uuid(), studentNumber: z.string(), name: z.string() }),
});

const attendanceMark = rosterStudent
  .extend({
    status: AttendanceStatusEnum.nullable().describe('Null for no mark yet.'),
    remarks: z.string().nullable(),
    recordedBy: z.uuid().nullable(),
    updatedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'AttendanceMark' });

export const attendanceDay = z
  .object({
    sectionId: z.uuid(),
    date: z.iso.date(),
    taken: z.boolean().describe('Whether any mark was recorded, for dropped students too.'),
    rows: z.array(attendanceMark).describe('Every enrolled student, by name.'),
  })
  .meta({ id: 'AttendanceDay' });

const attendanceCounts = rosterStudent
  .extend({ present: z.int(), absent: z.int(), late: z.int(), excused: z.int() })
  .meta({ id: 'AttendanceCounts' });

export const attendanceSummary = z
  .object({
    sectionId: z.uuid(),
    dates: z.array(z.iso.date()).describe('The dates taken, oldest first.'),
    rows: z.array(attendanceCounts).describe('Every enrolled student, by name.'),
  })
  .meta({ id: 'AttendanceSummary' });

export type AttendanceMark = z.infer<typeof attendanceMark>;
export type AttendanceDay = z.infer<typeof attendanceDay>;
export type AttendanceSummary = z.infer<typeof attendanceSummary>;
