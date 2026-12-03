import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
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
import gradesConfig from '../../config/grades.js';
import { auditLog } from '../../database/schemas/audit-log/audit-log.js';
import { grades } from '../../database/schemas/enrollments/grade.js';
import { sections } from '../../database/schemas/sections/section.js';
import { users } from '../../database/schemas/users/user.js';
import { SectionGradesRepository } from './section-grades.repository.js';

describe('SectionGradesRepository', () => {
  const { audit } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let repository: SectionGradesRepository;
  let termId: string;
  let sectionId: string;
  let userId: string;
  let ana: string;
  let ben: string;
  let year = 2030;

  const repositoryWith = (scale: ReturnType<typeof gradesConfig>) =>
    new SectionGradesRepository(database, audit, new ConfigService({ grades: scale }));

  const enroll = async (name: string, status: 'enrolled' | 'dropped' = 'enrolled') => {
    const student = await seedStudent(database);
    await database.update(users).set({ name }).where(eq(users.id, student.userId));
    return seedEnrollment(database, student.id, sectionId, status);
  };
  const save = (...rows: [string, string | null][]) =>
    repository.save(
      sectionId,
      rows.map(([enrollmentId, grade]) => ({ enrollmentId, grade })),
      userId,
    );
  const events = async () => (await auditEntries(database)).map(({ event }) => event);

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    repository = repositoryWith(gradesConfig());
  });

  beforeEach(async () => {
    await database.delete(auditLog);
    termId = await seedTerm(database, year++);
    sectionId = await seedSection(database, termId);
    const teacher = await seedTeacher(database);
    userId = teacher.userId;
    await database.update(sections).set({ teacherId: teacher.id }).where(eq(sections.id, sectionId));
    ben = await enroll('Ben');
    ana = await enroll('Ana');
  });

  it('lists the enrolled students by name, without the dropped', async () => {
    await enroll('Cleo', 'dropped');
    await save([ben, '1.00']);

    const roster = await repository.findBySection(sectionId);
    expect(roster).toMatchObject({ sectionId, submittedAt: null });
    expect(roster?.rows).toEqual([
      {
        enrollmentId: ana,
        student: {
          id: expect.any(String) as unknown,
          studentNumber: expect.any(String) as unknown,
          name: 'Ana',
        },
        grade: null,
        remarks: null,
        encodedBy: null,
        updatedAt: null,
      },
      expect.objectContaining({
        enrollmentId: ben,
        grade: '1.00',
        remarks: 'passed',
        encodedBy: userId,
        updatedAt: expect.any(String) as unknown,
      }),
    ]);
  });

  it('saves with remarks from the scale, logging one entry with only the changes', async () => {
    await save([ana, '3.00'], [ben, null]);
    const saved = await save([ana, '5.00'], [ben, null]);

    expect(saved?.rows).toMatchObject([
      { enrollmentId: ana, grade: '5.00', remarks: 'failed' },
      { enrollmentId: ben, grade: null, remarks: 'incomplete' },
    ]);
    expect(await auditEntries(database)).toMatchObject([
      {
        event: 'grades-saved',
        subjectType: 'section',
        subjectId: sectionId,
        changes: {
          old: { [ana]: null, [ben]: null },
          attributes: {
            [ana]: { grade: '3.00', remarks: 'passed' },
            [ben]: { grade: null, remarks: 'incomplete' },
          },
        },
      },
      {
        event: 'grades-saved',
        changes: {
          old: { [ana]: { grade: '3.00', remarks: 'passed' } },
          attributes: { [ana]: { grade: '5.00', remarks: 'failed' } },
        },
      },
    ]);
    expect((await auditEntries(database))[1]?.changes.attributes).not.toHaveProperty(ben);
  });

  it('keeps one row per enrollment and records who changed it last', async () => {
    await save([ana, '1.00']);
    await database
      .update(grades)
      .set({ updatedAt: new Date(0) })
      .where(eq(grades.enrollmentId, ana));
    const next = await seedTeacher(database);
    await database.update(sections).set({ teacherId: next.id }).where(eq(sections.id, sectionId));
    userId = next.userId;
    await save([ana, '2.00']);

    const [row, ...others] = await database.select().from(grades).where(eq(grades.enrollmentId, ana));
    expect(others).toEqual([]);
    expect(row).toMatchObject({ grade: '2.00', encodedBy: next.userId });
    expect(row?.updatedAt.getTime()).toBeGreaterThan(0);
  });

  it('logs nothing when nothing changes', async () => {
    await save([ana, '1.00']);
    await save([ana, '1.00']);
    await expect(events()).resolves.toEqual(['grades-saved']);
  });

  it("follows a school's own scale", async () => {
    const percent = repositoryWith({ allowed: ['74.00', '100.00'], passing: ['100.00'] });
    const rows = [
      { enrollmentId: ana, grade: '100.00' },
      { enrollmentId: ben, grade: '74.00' },
    ];
    await expect(percent.save(sectionId, rows, userId)).resolves.toMatchObject({
      rows: [
        { grade: '100.00', remarks: 'passed' },
        { grade: '74.00', remarks: 'failed' },
      ],
    });
    await expect(save([ana, '100.00'])).rejects.toThrow(UnprocessableEntityException);
  });

  it('saves nothing when a row is invalid', async () => {
    const dropped = await enroll('Cleo', 'dropped');
    const elsewhere = await seedEnrollment(
      database,
      (await seedStudent(database)).id,
      await seedSection(database, termId),
    );
    for (const id of [dropped, elsewhere, missingId]) {
      await expect(save([ana, '1.00'], [id, '1.00'])).rejects.toMatchObject({
        response: { errors: [{ path: 'grades.1.enrollmentId' }] },
      });
    }
    await expect(save([ana, '1.00'], [ben, '4.00'])).rejects.toMatchObject({
      response: { errors: [{ path: 'grades.1.grade' }] },
    });
    await expect(events()).resolves.toEqual([]);
    expect((await repository.findBySection(sectionId))?.rows[0]?.grade).toBeNull();
  });

  it("takes writes only from the section's teacher", async () => {
    const other = (await seedTeacher(database)).userId;
    await expect(repository.findAccess(sectionId, userId)).resolves.toEqual({ taught: true });
    await expect(repository.findAccess(sectionId, other)).resolves.toEqual({ taught: false });
    await expect(repository.save(sectionId, [{ enrollmentId: ana, grade: '1.00' }], other)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(repository.submit(sectionId, await seedUser(database))).rejects.toThrow(ForbiddenException);

    await database.update(sections).set({ teacherId: null }).where(eq(sections.id, sectionId));
    await expect(save([ana, '1.00'])).rejects.toThrow(ForbiddenException);
  });

  it('submits once every enrolled student has a grade or an incomplete', async () => {
    await enroll('Cleo', 'dropped');
    await expect(repository.submit(sectionId, userId)).rejects.toMatchObject({
      rule: 'grades-missing',
      response: { missing: [ana, ben] },
    });
    await save([ana, '1.00'], [ben, null]);
    const submitted = await repository.submit(sectionId, userId);

    expect(submitted?.submittedAt).toEqual(expect.any(String));
    expect((await auditEntries(database)).at(-1)).toMatchObject({
      event: 'grades-submitted',
      subjectId: sectionId,
      changes: {
        old: { gradesSubmittedAt: null },
        attributes: { gradesSubmittedAt: submitted?.submittedAt },
      },
    });
    await expect(save([ana, '2.00'])).rejects.toMatchObject({ rule: 'grades-locked' });
    await expect(repository.submit(sectionId, userId)).rejects.toMatchObject({
      rule: 'grades-locked',
    });
  });

  it('unlocks with the reason, and does nothing when already open', async () => {
    await repository.unlock(sectionId, 'Not yet.');
    await expect(events()).resolves.toEqual([]);

    await save([ana, '1.00'], [ben, '1.00']);
    const submitted = await repository.submit(sectionId, userId);
    await expect(repository.unlock(sectionId, 'Wrong grade.')).resolves.toMatchObject({
      submittedAt: null,
    });
    expect((await auditEntries(database)).at(-1)).toMatchObject({
      event: 'grades-unlocked',
      changes: {
        old: { gradesSubmittedAt: submitted?.submittedAt },
        attributes: { gradesSubmittedAt: null },
      },
      properties: { reason: 'Wrong grade.' },
    });
    await expect(save([ana, '2.00'])).resolves.not.toBeNull();
  });

  it('treats a missing or deleted section as missing', async () => {
    await database.update(sections).set({ deletedAt: new Date() }).where(eq(sections.id, sectionId));
    for (const id of [sectionId, missingId]) {
      await expect(repository.findAccess(id, userId)).resolves.toBeNull();
      await expect(repository.findBySection(id)).resolves.toBeNull();
      await expect(repository.save(id, [{ enrollmentId: ana, grade: '1.00' }], userId)).resolves.toBeNull();
      await expect(repository.submit(id, userId)).resolves.toBeNull();
      await expect(repository.unlock(id, 'x')).resolves.toBeNull();
    }
  });
});
