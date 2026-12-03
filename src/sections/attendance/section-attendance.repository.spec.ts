import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { AttendanceStatusEnum } from '../../lib/enums/attendance-status.js';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import {
  seedEnrollment,
  seedSection,
  seedStudent,
  seedTeacher,
  seedTerm,
  seedUser,
} from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { auditLog } from '../../database/schemas/audit-log/audit-log.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { attendanceRecords } from '../../database/schemas/sections/attendance-record.js';
import { sections } from '../../database/schemas/sections/section.js';
import { users } from '../../database/schemas/users/user.js';
import { SectionAttendanceRepository } from './section-attendance.repository.js';

type Row = [enrollmentId: string, status: AttendanceStatusEnum, remarks?: string];

describe('SectionAttendanceRepository', () => {
  const { audit } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let repository: SectionAttendanceRepository;
  let termId: string;
  let sectionId: string;
  let userId: string;
  let ana: string;
  let ben: string;
  let year = 2030;

  /** A date in the term, which runs from August 9 to December 17. */
  const day = (monthDay: string) => `${year}-${monthDay}`;

  const enroll = async (name: string, status: 'enrolled' | 'dropped' = 'enrolled', section = sectionId) => {
    const student = await seedStudent(database);
    await database.update(users).set({ name }).where(eq(users.id, student.userId));
    return seedEnrollment(database, student.id, section, status);
  };
  const drop = (id: string) =>
    database.update(enrollments).set({ status: 'dropped', droppedAt: new Date() }).where(eq(enrollments.id, id));
  const record = (
    date: string,
    rows: Row[],
    { today = `${year + 1}-01-01`, recordedBy = userId, section = sectionId } = {},
  ) =>
    repository.record(
      { sectionId: section, date, recordedBy, today },
      rows.map(([enrollmentId, status, remarks = null]) => ({ enrollmentId, status, remarks })),
    );
  const everyone = (): Row[] => [
    [ana, 'present'],
    [ben, 'absent'],
  ];

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    repository = new SectionAttendanceRepository(database, audit);
  });

  beforeEach(async () => {
    await database.delete(auditLog);
    termId = await seedTerm(database, ++year);
    sectionId = await seedSection(database, termId);
    const teacher = await seedTeacher(database);
    userId = teacher.userId;
    await database.update(sections).set({ teacherId: teacher.id }).where(eq(sections.id, sectionId));
    ben = await enroll('Ben');
    ana = await enroll('Ana');
  });

  it('lists the enrolled students by name, unmarked before the day is taken', async () => {
    await enroll('Cleo', 'dropped');

    const found = await repository.findDay(sectionId, day('09-01'));
    expect(found).toMatchObject({ sectionId, date: day('09-01'), taken: false });
    expect(found?.rows).toEqual([
      {
        enrollmentId: ana,
        student: {
          id: expect.any(String) as unknown,
          studentNumber: expect.any(String) as unknown,
          name: 'Ana',
        },
        status: null,
        remarks: null,
        recordedBy: null,
        updatedAt: null,
      },
      expect.objectContaining({ enrollmentId: ben, status: null }),
    ]);
  });

  it('refuses a first save that leaves a student out, and stores nothing', async () => {
    await expect(record(day('09-01'), [[ana, 'present']])).rejects.toMatchObject({
      rule: 'attendance-incomplete',
      response: { missing: [ben] },
    });
    expect(await repository.findDay(sectionId, day('09-01'))).toMatchObject({ taken: false });
    expect(await auditEntries(database)).toEqual([]);

    // Each date has its own first save.
    await record(day('09-01'), everyone());
    await expect(record(day('09-02'), [[ana, 'present']])).rejects.toMatchObject({
      rule: 'attendance-incomplete',
    });
  });

  it('corrects only the students sent, with one entry of the changes', async () => {
    const date = day('09-01');
    await record(date, everyone());
    const saved = await record(date, [[ben, 'excused', 'Sick']]);

    expect(saved).toMatchObject({
      taken: true,
      rows: [
        { enrollmentId: ana, status: 'present', remarks: null, recordedBy: userId },
        { enrollmentId: ben, status: 'excused', remarks: 'Sick' },
      ],
    });
    expect(
      await database.select().from(attendanceRecords).where(eq(attendanceRecords.sectionId, sectionId)),
    ).toHaveLength(2);
    expect(await auditEntries(database)).toMatchObject([
      {
        event: 'attendance-recorded',
        subjectType: 'section',
        subjectId: sectionId,
        changes: {
          old: { [ana]: null, [ben]: null },
          attributes: {
            [ana]: { status: 'present', remarks: null },
            [ben]: { status: 'absent', remarks: null },
          },
        },
        properties: { date },
      },
      {
        event: 'attendance-recorded',
        changes: {
          old: { [ben]: { status: 'absent', remarks: null } },
          attributes: { [ben]: { status: 'excused', remarks: 'Sick' } },
        },
        properties: { date },
      },
    ]);
  });

  it('clears the remarks a correction leaves out', async () => {
    await record(day('09-01'), [
      [ana, 'late', 'Traffic'],
      [ben, 'present'],
    ]);
    const saved = await record(day('09-01'), [[ana, 'late']]);
    expect(saved?.rows[0]).toMatchObject({ status: 'late', remarks: null });
  });

  it('skips unchanged rows, and logs nothing when all are', async () => {
    const before = await record(day('09-01'), everyone());
    const after = await record(day('09-01'), everyone());

    expect(after).toEqual(before);
    expect(await auditEntries(database)).toHaveLength(1);
  });

  it('refuses dropped, other-section and missing enrollments', async () => {
    const dropped = await enroll('Cleo', 'dropped');
    const elsewhere = await enroll('Dan', 'enrolled', await seedSection(database, termId));
    for (const id of [dropped, elsewhere, missingId]) {
      await expect(record(day('09-01'), [...everyone(), [id, 'present']])).rejects.toMatchObject({
        status: 422,
        response: { errors: [{ path: 'records.2.enrollmentId' }] },
      });
    }
  });

  it("takes the term's first and last day, and none outside", async () => {
    await record(day('08-09'), everyone());
    await record(day('12-17'), everyone());
    for (const date of [day('08-08'), day('12-18')]) {
      await expect(record(date, everyone())).rejects.toMatchObject({
        status: 422,
        response: { errors: [{ path: 'date' }] },
      });
    }
  });

  it('takes today, and no later day', async () => {
    const today = day('09-01');
    await record(today, everyone(), { today });
    await expect(record(day('09-02'), everyone(), { today })).rejects.toThrow(UnprocessableEntityException);
  });

  it("keeps a dropped student's records, out of the roster and the summary", async () => {
    await record(day('09-01'), everyone());
    await drop(ben);

    expect(await repository.findDay(sectionId, day('09-01'))).toMatchObject({
      taken: true,
      rows: [{ enrollmentId: ana }],
    });
    await expect(record(day('09-01'), [[ben, 'present']])).rejects.toMatchObject({ status: 422 });
    expect(
      await database.select().from(attendanceRecords).where(eq(attendanceRecords.enrollmentId, ben)),
    ).toMatchObject([{ status: 'absent' }]);

    await drop(ana);
    expect(await repository.summarize(sectionId)).toEqual({
      sectionId,
      dates: [day('09-01')],
      rows: [],
    });
    expect(await repository.findDay(sectionId, day('09-01'))).toMatchObject({ taken: true });
  });

  it('leaves a student who enrolled later unmarked until sent', async () => {
    await record(day('09-01'), everyone());
    const cleo = await enroll('Cleo');

    const corrected = await record(day('09-01'), [[ana, 'late']]);
    expect(corrected?.rows[2]).toMatchObject({ enrollmentId: cleo, status: null });
    const marked = await record(day('09-01'), [[cleo, 'present']]);
    expect(marked?.rows[2]).toMatchObject({ enrollmentId: cleo, status: 'present' });
  });

  it('counts each status over the term, for this section only', async () => {
    const other = await seedSection(database, termId);
    await enroll('Dan', 'enrolled', other);
    await record(day('09-02'), [
      [ana, 'late'],
      [ben, 'excused'],
    ]);
    await record(day('09-01'), everyone());
    await record(day('09-03'), everyone());

    expect(await repository.summarize(sectionId)).toMatchObject({
      dates: [day('09-01'), day('09-02'), day('09-03')],
      rows: [
        { enrollmentId: ana, present: 2, absent: 0, late: 1, excused: 0 },
        { enrollmentId: ben, present: 0, absent: 2, late: 0, excused: 1 },
      ],
    });
    expect(await repository.summarize(other)).toMatchObject({
      dates: [],
      rows: [{ present: 0, absent: 0, late: 0, excused: 0 }],
    });
  });

  it('still records once the grades are submitted', async () => {
    await database.update(sections).set({ gradesSubmittedAt: new Date() }).where(eq(sections.id, sectionId));
    expect(await record(day('09-01'), everyone())).toMatchObject({ taken: true });
  });

  it('refuses anyone but the current teacher', async () => {
    const recordedBy = await seedUser(database);
    await expect(record(day('09-01'), everyone(), { recordedBy })).rejects.toThrow(ForbiddenException);
    expect(await repository.findAccess(sectionId, recordedBy)).toEqual({ taught: false });
    expect(await repository.findAccess(sectionId, userId)).toEqual({ taught: true });
  });

  it('finds nothing in a missing or deleted section', async () => {
    await database.update(sections).set({ deletedAt: new Date() }).where(eq(sections.id, sectionId));
    for (const section of [sectionId, missingId]) {
      expect(await record(day('09-01'), everyone(), { section })).toBeNull();
      expect(await repository.findDay(section, day('09-01'))).toBeNull();
      expect(await repository.summarize(section)).toBeNull();
      expect(await repository.findAccess(section, userId)).toBeNull();
    }
  });
});
