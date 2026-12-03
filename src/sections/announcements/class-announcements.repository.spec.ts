import { ForbiddenException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { caller, listQuery } from '../../../tests/helpers/list.js';
import { seedEnrollment, seedSection, seedStudent, seedTeacher, seedTerm } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { auditLog } from '../../database/schemas/audit-log/audit-log.js';
import { enrollments } from '../../database/schemas/enrollments/enrollment.js';
import { classAnnouncements } from '../../database/schemas/sections/class-announcement.js';
import { sections } from '../../database/schemas/sections/section.js';
import { defined } from '../../lib/utils.js';
import { announcementFeedList, classAnnouncementsList } from './class-announcements.list.js';
import { ClassAnnouncementsRepository } from './class-announcements.repository.js';

describe('ClassAnnouncementsRepository', () => {
  const { audit } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  const now = new Date('2030-01-10T00:00:00.000Z');
  const past = new Date('2030-01-05T00:00:00.000Z');
  const older = new Date('2030-01-01T00:00:00.000Z');
  const future = new Date('2030-01-20T00:00:00.000Z');
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let repository: ClassAnnouncementsRepository;
  let termId: string;
  let sectionId: string;
  let userId: string;
  let studentUserId: string;
  let enrollmentId: string;
  let year = 2030;

  const post = (title: string, publishedAt: Date | null, at = now) =>
    repository.create({ sectionId, userId, now: at }, { title, body: 'Body', publishedAt }).then(defined);
  const target = (id: string, at = now) => ({ sectionId, id, userId, now: at });
  const list = async (taught: boolean, filter: Record<string, unknown> = {}) => {
    const query = listQuery({
      sort: [
        { key: 'publishedAt', descending: true },
        { key: 'createdAt', descending: true },
      ],
      filter,
    });
    const page = await repository.findBySection(
      sectionId,
      classAnnouncementsList.window(query, caller('teacher')),
      { taught },
      now,
    );
    expect(page.meta.total).toBe(page.data.length);
    return page.data.map(({ title }) => title);
  };
  const feed = async (filter: Record<string, unknown> = {}, reader = studentUserId) => {
    const query = listQuery({ sort: [{ key: 'publishedAt', descending: true }], filter });
    const page = await repository.findFeed(reader, announcementFeedList.window(query, caller('student')), now);
    expect(page.meta.total).toBe(page.data.length);
    return page.data;
  };
  const events = async () => (await auditEntries(database)).map(({ event }) => event);

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    repository = new ClassAnnouncementsRepository(database, audit);
  });

  beforeEach(async () => {
    await database.delete(auditLog);
    termId = await seedTerm(database, year++);
    sectionId = await seedSection(database, termId);
    const teacher = await seedTeacher(database);
    userId = teacher.userId;
    await database.update(sections).set({ teacherId: teacher.id }).where(eq(sections.id, sectionId));
    const student = await seedStudent(database);
    studentUserId = student.userId;
    enrollmentId = await seedEnrollment(database, student.id, sectionId);
  });

  it('tells the teacher, enrolled students and others apart', async () => {
    const access = (id: string) => repository.findAccess(sectionId, id);
    await expect(access(userId)).resolves.toEqual({ taught: true, enrolled: false });
    await expect(access(studentUserId)).resolves.toEqual({ taught: false, enrolled: true });
    await expect(access(missingId)).resolves.toEqual({ taught: false, enrolled: false });

    await database
      .update(enrollments)
      .set({ status: 'dropped', droppedAt: now })
      .where(eq(enrollments.id, enrollmentId));
    await expect(access(studentUserId)).resolves.toEqual({ taught: false, enrolled: false });
  });

  it('computes the status, and publishes at the exact time', async () => {
    await expect(post('Draft', null)).resolves.toMatchObject({
      status: 'draft',
      publishedAt: null,
      postedBy: userId,
    });
    const { id } = await post('Later', future);
    const read = (at: Date) => repository.findOne(sectionId, id, { taught: false }, at);
    await expect(read(new Date(future.getTime() - 1))).resolves.toBeNull();
    await expect(read(future)).resolves.toMatchObject({ status: 'published' });
  });

  it('stores a past publish time as now', async () => {
    const created = await post('Old', past);
    expect(created).toMatchObject({ publishedAt: now.toISOString(), status: 'published' });

    const later = new Date('2030-01-11T00:00:00.000Z');
    await expect(repository.update(target(created.id, later), { publishedAt: older })).resolves.toMatchObject({
      publishedAt: later.toISOString(),
    });
  });

  it('keeps the publish time when it is sent back unchanged', async () => {
    const { id } = await post('Post', past, past);
    await expect(repository.update(target(id), { title: 'Edited', publishedAt: past })).resolves.toMatchObject({
      title: 'Edited',
      publishedAt: past.toISOString(),
    });
    await expect(repository.update(target(id), { publishedAt: null })).resolves.toMatchObject({
      status: 'draft',
    });
  });

  it('lists newest first: everything for the teacher, published only for students', async () => {
    await post('Draft', null);
    await post('Older', older, older);
    await post('Newer', past, past);
    await post('Scheduled', future);
    const { id } = await post('Deleted', past, past);
    await repository.delete(target(id));

    await expect(list(true)).resolves.toEqual(['Scheduled', 'Newer', 'Older', 'Draft']);
    await expect(list(true, { trashed: 'only' })).resolves.toEqual(['Deleted']);
    await expect(list(false)).resolves.toEqual(['Newer', 'Older']);
    // Even if the filter got through.
    await expect(list(false, { trashed: 'with' })).resolves.toEqual(['Newer', 'Older']);
    await expect(list(false, { trashed: 'only' })).resolves.toEqual([]);
  });

  it('hides drafts, scheduled and deleted posts from students', async () => {
    const draft = await post('Draft', null);
    const scheduled = await post('Scheduled', future);
    const deleted = await post('Deleted', past);
    await repository.delete(target(deleted.id));

    for (const { id } of [draft, scheduled, deleted]) {
      await expect(repository.findOne(sectionId, id, { taught: false }, now)).resolves.toBeNull();
      await expect(repository.findOne(sectionId, id, { taught: true }, now)).resolves.toMatchObject({ id });
    }
  });

  it('feeds published posts of enrolled sections only, each with its class', async () => {
    await post('Draft', null);
    await post('Scheduled', future);
    await post('Older', older, older);
    const deleted = await post('Deleted', past);
    await repository.delete(target(deleted.id));
    const first = sectionId;

    const second = await seedSection(database, termId);
    const unrelated = await seedSection(database, termId);
    await database.insert(classAnnouncements).values([
      { sectionId: second, title: 'Second', body: 'x', postedBy: userId, publishedAt: past },
      { sectionId: unrelated, title: 'Unrelated', body: 'x', postedBy: userId, publishedAt: past },
    ]);
    const [seat] = await database.select().from(enrollments).where(eq(enrollments.id, enrollmentId));
    const secondSeat = await seedEnrollment(database, defined(seat).studentId, second);
    // A classmate doesn't repeat the post.
    await seedEnrollment(database, (await seedStudent(database)).id, second);

    const titles = async (filter = {}) => (await feed(filter)).map(({ title }) => title);
    await expect(titles()).resolves.toEqual(['Second', 'Older']);
    await expect(titles({ sectionId: first })).resolves.toEqual(['Older']);
    await expect(titles({ sectionId: unrelated })).resolves.toEqual([]);
    expect((await feed())[0]?.section).toEqual({
      id: second,
      code: 'A',
      subject: {
        id: expect.any(String) as unknown,
        code: expect.any(String) as unknown,
        title: expect.any(String) as unknown,
      },
    });
    await expect(feed({}, userId)).resolves.toEqual([]);

    await database.update(enrollments).set({ status: 'dropped', droppedAt: now }).where(eq(enrollments.id, secondSeat));
    await expect(titles()).resolves.toEqual(['Older']);
    await database.update(sections).set({ deletedAt: now }).where(eq(sections.id, first));
    await expect(titles()).resolves.toEqual([]);
  });

  it("lets only the current teacher write, including a past teacher's posts", async () => {
    const { id } = await post('Post', null);
    const author = userId;
    const next = await seedTeacher(database);
    await database.update(sections).set({ teacherId: next.id }).where(eq(sections.id, sectionId));

    for (const write of [
      () => post('No', null),
      () => repository.update(target(id), { title: 'No' }),
      () => repository.delete(target(id)),
      () => repository.restore(target(id)),
    ]) {
      await expect(write()).rejects.toThrow(ForbiddenException);
    }

    userId = next.userId;
    await expect(repository.update(target(id), { title: 'Mine' })).resolves.toMatchObject({
      title: 'Mine',
      postedBy: author,
    });
  });

  it('deletes and restores', async () => {
    const { id } = await post('Post', null);
    await expect(repository.delete(target(id))).resolves.toBe(true);
    await expect(repository.delete(target(id))).resolves.toBe(false);
    await expect(repository.update(target(id), { title: 'x' })).resolves.toBeNull();
    await expect(repository.restore(target(id))).resolves.toMatchObject({ deletedAt: null });
    await expect(repository.restore(target(id))).resolves.toMatchObject({ deletedAt: null });
    await expect(events()).resolves.toEqual(['created', 'deleted', 'restored']);
  });

  it('logs only what changed, and nothing when nothing did', async () => {
    const { id } = await post('Post', null);
    await repository.update(target(id), { title: 'Post' });
    await repository.update(target(id), {});
    await expect(events()).resolves.toEqual(['created']);

    await repository.update(target(id), { title: 'Edited' });
    expect((await auditEntries(database)).at(-1)).toMatchObject({
      event: 'updated',
      subjectType: 'class-announcement',
      subjectId: id,
      changes: { old: { title: 'Post' }, attributes: { title: 'Edited' } },
      properties: { sectionId },
    });
  });

  it('treats a post of another section, or a deleted section, as missing', async () => {
    const { id } = await post('Post', past);
    const own = sectionId;
    const [{ teacherId }] = (await database.select().from(sections).where(eq(sections.id, own))) as [
      typeof sections.$inferSelect,
    ];
    sectionId = await seedSection(database, termId);
    await database.update(sections).set({ teacherId }).where(eq(sections.id, sectionId));

    const expectMissing = async () => {
      await expect(repository.update(target(id), { title: 'x' })).resolves.toBeNull();
      await expect(repository.delete(target(id))).resolves.toBe(false);
      await expect(repository.restore(target(id))).resolves.toBeNull();
    };
    await expect(repository.findOne(sectionId, id, { taught: true }, now)).resolves.toBeNull();
    await expectMissing();

    sectionId = own;
    await database.update(sections).set({ deletedAt: now }).where(eq(sections.id, own));
    await expect(repository.findAccess(own, userId)).resolves.toBeNull();
    await expect(
      repository.create({ sectionId: own, userId, now }, { title: 'x', body: 'x', publishedAt: null }),
    ).resolves.toBeNull();
    await expectMissing();
  });
});
