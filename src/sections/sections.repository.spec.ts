import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { seedSubject, seedTeacher, seedTerm, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { sectionSchedules } from '../database/schemas/sections/section-schedule.js';
import { users } from '../database/schemas/users/user.js';
import { SubjectsRepository } from '../subjects/subjects.repository.js';
import { TeachersRepository } from '../teachers/teachers.repository.js';
import { TermsRepository } from '../terms/terms.repository.js';
import { isTaughtBy } from './is-taught-by.js';
import { sectionsList } from './sections.list.js';
import { type CreateSectionInput, SectionsRepository } from './sections.repository.js';

describe('SectionsRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: SectionsRepository;
  let subjects: SubjectsRepository;
  let teachers: TeachersRepository;
  let termId: string;
  let subjectId: string;
  let teacher: { id: string; userId: string };

  const missingId = '00000000-0000-4000-8000-000000000000';
  const monday = { dayOfWeek: 'monday', startsAt: '08:00', endsAt: '09:30', room: '101' } as const;
  const mondayLate = { ...monday, startsAt: '13:00', endsAt: '14:30' };
  const friday = { ...monday, dayOfWeek: 'friday' } as const;

  const input = (overrides: Partial<CreateSectionInput> = {}): CreateSectionInput => ({
    termId,
    subjectId,
    code: 'A',
    capacity: 40,
    schedules: [monday],
    ...overrides,
  });
  const listed = async (raw: Record<string, string>) =>
    rows(repository.findAll(sectionsList.window(sectionsList.schema.parse(raw), caller('registrar'))));
  const codes = async (raw: Record<string, string>) => (await listed(raw)).map((section) => section.code);
  const entries = async () =>
    (await auditEntries(testDatabase.database)).filter((entry) => entry.subjectType === 'section');
  const events = async () => (await entries()).map(({ event }) => event);
  const deactivateAccount = (userId: string) =>
    testDatabase.database.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, userId));
  const ruled = (rule: string): Error => expect.objectContaining({ rule }) as Error;
  const invalid = (path: string): Error =>
    expect.objectContaining({
      response: expect.objectContaining({
        errors: [expect.objectContaining({ path }) as unknown],
      }) as unknown,
    }) as Error;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new SectionsRepository(testDatabase.database, audit);
    subjects = new SubjectsRepository(testDatabase.database, audit);
    teachers = new TeachersRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    termId = await seedTerm(testDatabase.database);
    subjectId = await seedSubject(testDatabase.database);
    teacher = await seedTeacher(testDatabase.database);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a section, its meetings by day, then start time', async () => {
    const created = await repository.create(input({ schedules: [friday, mondayLate, monday] }));

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      termId,
      subjectId,
      teacherId: null,
      code: 'A',
      capacity: 40,
      gradesSubmittedAt: null,
      deletedAt: null,
      schedules: [monday, mondayLate, friday],
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    await expect(listed({})).resolves.toEqual([created]);
    expect((await entries())[0]?.changes).toMatchObject({
      attributes: { code: 'A', schedules: [monday, mondayLate, friday] },
    });
  });

  it('refuses a missing term, subject or teacher, and deleted ones', async () => {
    await expect(repository.create(input({ termId: missingId }))).rejects.toThrow(invalid('termId'));
    await expect(repository.create(input({ subjectId: missingId }))).rejects.toThrow(UnprocessableEntityException);
    await expect(repository.create(input({ teacherId: missingId }))).rejects.toThrow(invalid('teacherId'));

    await teachers.delete(teacher.id);
    await expect(repository.create(input({ teacherId: teacher.id }))).rejects.toThrow(invalid('teacherId'));
    await subjects.delete(subjectId);
    await expect(repository.create(input())).rejects.toThrow(invalid('subjectId'));
    await expect(listed({})).resolves.toEqual([]);
  });

  it('refuses a deactivated subject or teacher for a new section', async () => {
    await deactivateAccount(teacher.userId);
    await expect(repository.create(input({ teacherId: teacher.id }))).rejects.toThrow(ruled('record-deactivated'));

    await subjects.deactivate(subjectId);
    await expect(repository.create(input())).rejects.toThrow(ruled('record-deactivated'));
    await expect(listed({})).resolves.toEqual([]);
  });

  it('keeps the code unique per term and subject, even against a deleted section', async () => {
    const { id } = await repository.create(input());
    const other = await repository.create(input({ code: 'B' }));
    await expect(repository.update({ id: other.id, code: 'A' })).rejects.toThrow(ConflictException);

    await repository.delete(id);
    await expect(repository.create(input())).rejects.toThrow('possibly deleted');

    const otherSubject = await seedSubject(testDatabase.database);
    await expect(repository.create(input({ subjectId: otherSubject }))).resolves.toMatchObject({
      code: 'A',
    });
    const otherTerm = await seedTerm(testDatabase.database, 2030);
    await expect(repository.create(input({ termId: otherTerm }))).resolves.toMatchObject({
      code: 'A',
    });
  });

  it('replaces the meetings on update, and keeps them when none are sent', async () => {
    const { id } = await repository.create(input({ schedules: [monday, mondayLate] }));

    await expect(repository.update({ id, capacity: 30 })).resolves.toMatchObject({
      capacity: 30,
      schedules: [monday, mondayLate],
    });
    await expect(repository.update({ id, schedules: [friday] })).resolves.toMatchObject({
      schedules: [friday],
    });
    await expect(repository.findById(id)).resolves.toMatchObject({ schedules: [friday] });
    await expect(testDatabase.database.select().from(sectionSchedules)).resolves.toHaveLength(1);

    expect((await entries()).at(-1)?.changes).toEqual({
      old: { schedules: [monday, mondayLate] },
      attributes: { schedules: [friday] },
    });
  });

  it('logs nothing for an update that changes nothing', async () => {
    const created = await repository.create(input({ schedules: [monday, friday] }));

    await expect(repository.update({ id: created.id, code: 'A', schedules: [friday, monday] })).resolves.toEqual(
      created,
    );
    await expect(repository.update({ id: created.id })).resolves.toEqual(created);
    await expect(events()).resolves.toEqual(['created']);
  });

  it('assigns and clears the teacher, logging only a real change', async () => {
    const { id } = await repository.create(input());

    await expect(repository.assignTeacher(id, teacher.id)).resolves.toMatchObject({
      teacherId: teacher.id,
      schedules: [monday],
    });
    await repository.assignTeacher(id, teacher.id);
    await expect(repository.assignTeacher(id, null)).resolves.toMatchObject({ teacherId: null });
    await repository.assignTeacher(id, null);

    expect((await entries()).map(({ event, changes }) => [event, changes]).slice(1)).toEqual([
      ['teacher-assigned', { old: { teacherId: null }, attributes: { teacherId: teacher.id } }],
      ['teacher-assigned', { old: { teacherId: teacher.id }, attributes: { teacherId: null } }],
    ]);
  });

  it('refuses to assign a missing or deactivated teacher', async () => {
    const { id } = await repository.create(input());
    await expect(repository.assignTeacher(id, missingId)).rejects.toThrow(invalid('teacherId'));

    await deactivateAccount(teacher.userId);
    await expect(repository.assignTeacher(id, teacher.id)).rejects.toThrow(ruled('record-deactivated'));
    await expect(repository.findById(id)).resolves.toMatchObject({ teacherId: null });
  });

  it('runs the lifecycle: soft delete, restore, force delete', async () => {
    const created = await repository.create(input());
    const { id } = created;
    await expect(repository.forceDelete(id)).rejects.toThrow(ruled('record-not-deleted'));

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(repository.update({ id, capacity: 1 })).resolves.toBeNull();
    await expect(repository.assignTeacher(id, null)).resolves.toBeNull();
    await expect(codes({})).resolves.toEqual([]);
    await expect(codes({ 'filter[trashed]': 'only' })).resolves.toEqual(['A']);

    await expect(repository.restore(id)).resolves.toEqual(created);
    await expect(repository.restore(id)).resolves.toEqual(created);
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toBe(true);
    await expect(testDatabase.database.select().from(sectionSchedules)).resolves.toEqual([]);

    await expect(events()).resolves.toEqual(['created', 'deleted', 'restored', 'deleted', 'force-deleted']);
    expect((await entries()).at(-1)?.changes).toMatchObject({ old: { schedules: [monday] } });
  });

  it('reports a missing section', async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(repository.update({ id: missingId, code: 'B' })).resolves.toBeNull();
    await expect(repository.assignTeacher(missingId, null)).resolves.toBeNull();
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.restore(missingId)).resolves.toBeNull();
    await expect(repository.forceDelete(missingId)).resolves.toBe(false);
  });

  it('filters and sorts', async () => {
    const otherSubject = await seedSubject(testDatabase.database);
    const otherTerm = await seedTerm(testDatabase.database, 2030);
    await repository.create(input({ code: 'C', termId: otherTerm, capacity: 10 }));
    await repository.create(input({ code: 'B', subjectId: otherSubject, capacity: 20 }));
    await repository.create(input({ teacherId: teacher.id }));

    await expect(codes({})).resolves.toEqual(['A', 'B', 'C']);
    await expect(codes({ sort: 'capacity' })).resolves.toEqual(['C', 'B', 'A']);
    await expect(codes({ 'filter[termId]': otherTerm })).resolves.toEqual(['C']);
    await expect(codes({ 'filter[subjectId]': otherSubject })).resolves.toEqual(['B']);
    await expect(codes({ 'filter[teacherId]': teacher.id })).resolves.toEqual(['A']);
    await expect(codes({ 'filter[code]': 'b' })).resolves.toEqual(['B']);
  });

  it('includes the term, subject and teacher, leaving out deleted ones', async () => {
    const { id } = await repository.create(input({ teacherId: teacher.id }));
    const include = 'term,subject,teacher';

    const [section] = await listed({ include });
    expect(section).toMatchObject({
      term: { id: termId },
      subject: { id: subjectId },
      teacher: { id: teacher.id, email: expect.any(String) as unknown },
    });
    await expect(repository.findById(id, new Set(['term', 'subject', 'teacher'] as const))).resolves.toEqual(section);

    await teachers.delete(teacher.id);
    await subjects.delete(subjectId);
    const [after] = await listed({ include });
    expect(after).toMatchObject({ term: { id: termId }, subjectId, teacherId: teacher.id });
    expect(after).not.toHaveProperty('subject');
    expect(after).not.toHaveProperty('teacher');
  });

  it('keeps the term, subject and teacher it uses from being deleted for good', async () => {
    await repository.create(input({ teacherId: teacher.id }));
    await subjects.delete(subjectId);
    await teachers.delete(teacher.id);

    await expect(new TermsRepository(testDatabase.database, audit).delete(termId)).rejects.toThrow('still in use');
    await expect(subjects.forceDelete(subjectId)).rejects.toThrow('still in use');
    await expect(teachers.forceDelete(teacher.id)).rejects.toThrow('still in use');
  });

  it('knows who teaches a section', async () => {
    const { database } = testDatabase;
    const section = await repository.create(input({ teacherId: teacher.id }));

    await expect(isTaughtBy(database, section, teacher.userId)).resolves.toBe(true);
    const other = await seedUser(database);
    await expect(isTaughtBy(database, section, other)).resolves.toBe(false);
    await expect(isTaughtBy(database, { teacherId: null }, teacher.userId)).resolves.toBe(false);

    await teachers.delete(teacher.id);
    await expect(isTaughtBy(database, section, teacher.userId)).resolves.toBe(false);
  });
});
