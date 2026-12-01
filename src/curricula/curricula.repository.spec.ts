import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { seedCourse, seedSubject, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { courses } from '../database/schemas/catalog/course.js';
import { curriculumRequisites } from '../database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../database/schemas/catalog/curriculum-subject.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { defined } from '../lib/utils.js';
import { curriculaList } from './curricula.list.js';
import { CurriculaRepository } from './curricula.repository.js';
import { CurriculumSubjectsRepository } from './subjects/curriculum-subjects.repository.js';

describe('CurriculaRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: CurriculaRepository;
  let placements: CurriculumSubjectsRepository;
  let course: string;
  let user: string;

  const missingId = '00000000-0000-4000-8000-000000000000';

  const draft = (intakeSchoolYear = 2027) => repository.create({ courseId: course, intakeSchoolYear });
  const withSubject = async (intakeSchoolYear = 2027) => {
    const created = await draft(intakeSchoolYear);
    await placements.add(created.id, {
      subjectId: await seedSubject(testDatabase.database),
      yearLevel: 'first',
      term: 'first',
      category: 'major',
    });
    return created;
  };
  const rule = (code: string) => expect.objectContaining({ rule: code }) as unknown;
  const window = (raw: Record<string, string>, listedBy = caller('registrar')) =>
    curriculaList.window(curriculaList.schema.parse(raw), listedBy);
  const curriculumEvents = async () =>
    (await auditEntries(testDatabase.database))
      .filter((entry) => entry.subjectType === 'curriculum')
      .map(({ event }) => event);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new CurriculaRepository(testDatabase.database, audit);
    placements = new CurriculumSubjectsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    course = await seedCourse(testDatabase.database);
    user = await seedUser(testDatabase.database);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a draft, unique per course and intake year', async () => {
    const created = await draft();

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      courseId: course,
      intakeSchoolYear: 2027,
      status: 'draft',
      proposedBy: null,
      publishedBy: null,
      publishedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    await expect(draft()).rejects.toThrow(ConflictException);
    await expect(draft(2028)).resolves.toMatchObject({ intakeSchoolYear: 2028 });
  });

  it('refuses a missing or deactivated course, on create and on a move', async () => {
    await expect(repository.create({ courseId: missingId, intakeSchoolYear: 2027 })).rejects.toThrow(
      UnprocessableEntityException,
    );

    const inactive = await seedCourse(testDatabase.database, { deactivated: true });
    await expect(repository.create({ courseId: inactive, intakeSchoolYear: 2027 })).rejects.toThrow(RuleViolation);

    const created = await draft();
    await expect(repository.update({ id: created.id, courseId: inactive })).rejects.toEqual(rule('record-deactivated'));
  });

  it('moves through draft, proposed and published, stamping who and when', async () => {
    const created = await withSubject();

    const proposed = await repository.propose(created.id, user);
    expect(proposed).toMatchObject({ status: 'proposed', proposedBy: user });

    await expect(repository.returnToDraft(created.id)).resolves.toMatchObject({
      status: 'draft',
      proposedBy: null,
    });
    await repository.propose(created.id, user);

    const published = await repository.publish(created.id, user);
    expect(published).toMatchObject({ status: 'published', publishedBy: user });
    expect(published?.publishedAt).toEqual(expect.any(String));

    expect(await curriculumEvents()).toEqual(['created', 'proposed', 'returned-to-draft', 'proposed', 'published']);
  });

  it('refuses transitions from the wrong status', async () => {
    const created = await withSubject();

    await expect(repository.returnToDraft(created.id)).rejects.toEqual(rule('curriculum-not-proposed'));
    await expect(repository.publish(created.id, user)).rejects.toEqual(rule('curriculum-not-proposed'));
    await repository.propose(created.id, user);
    await expect(repository.propose(created.id, user)).rejects.toEqual(rule('curriculum-not-draft'));
    await repository.publish(created.id, user);
    await expect(repository.propose(created.id, user)).rejects.toEqual(rule('curriculum-not-draft'));
    await expect(repository.returnToDraft(created.id)).rejects.toEqual(rule('curriculum-not-proposed'));
  });

  it('refuses to propose a curriculum with no subjects', async () => {
    const created = await draft();

    await expect(repository.propose(created.id, user)).rejects.toEqual(rule('curriculum-empty'));
  });

  it('edits only a draft', async () => {
    const created = await withSubject();
    await expect(repository.update({ id: created.id, intakeSchoolYear: 2030 })).resolves.toMatchObject({
      intakeSchoolYear: 2030,
    });

    await repository.propose(created.id, user);
    await expect(repository.update({ id: created.id, intakeSchoolYear: 2031 })).rejects.toEqual(
      rule('curriculum-not-draft'),
    );

    await repository.publish(created.id, user);
    await expect(repository.update({ id: created.id, intakeSchoolYear: 2031 })).rejects.toEqual(
      rule('curriculum-locked'),
    );
    await expect(repository.update({ id: missingId, intakeSchoolYear: 2031 })).resolves.toBeNull();
  });

  it('deletes a draft or proposed curriculum with its subjects, never a published one', async () => {
    const created = await withSubject();
    const [placement] = (await placements.findAll(created.id)) ?? [];
    const other = await placements.add(created.id, {
      subjectId: await seedSubject(testDatabase.database),
      yearLevel: 'second',
      term: 'first',
      category: 'major',
    });
    await placements.addRequisite(created.id, defined(other).id, {
      requisiteId: defined(placement).id,
      type: 'prerequisite',
    });
    await repository.propose(created.id, user);

    await expect(repository.delete(created.id)).resolves.toBe(true);
    await expect(repository.findById(created.id)).resolves.toBeNull();
    await expect(testDatabase.database.select().from(curriculumSubjects)).resolves.toEqual([]);
    await expect(testDatabase.database.select().from(curriculumRequisites)).resolves.toEqual([]);
    await expect(repository.delete(created.id)).resolves.toBe(false);

    const published = await withSubject(2028);
    await repository.propose(published.id, user);
    await repository.publish(published.id, user);
    await expect(repository.delete(published.id)).rejects.toEqual(rule('curriculum-locked'));
  });

  it('lists with filters, the newest intake first, and includes', async () => {
    const older = await withSubject(2026);
    await draft(2027);
    await repository.propose(older.id, user);

    const years = async (raw: Record<string, string>) =>
      (await rows(repository.findAll(window(raw)))).map((item) => item.intakeSchoolYear);
    expect(await years({})).toEqual([2027, 2026]);
    expect(await years({ 'filter[status]': 'proposed' })).toEqual([2026]);
    expect(await years({ 'filter[intakeSchoolYear]': '2027' })).toEqual([2027]);
    expect(await years({ 'filter[courseId]': missingId })).toEqual([]);

    const [plain] = await rows(repository.findAll(window({})));
    expect(plain).not.toHaveProperty('course');
    expect(plain).not.toHaveProperty('curriculumSubjects');

    const included = await rows(
      repository.findAll(window({ include: 'course,curriculumSubjects', sort: 'intakeSchoolYear' })),
    );
    const [code] = await testDatabase.database
      .select({ code: courses.code })
      .from(courses)
      .where(eq(courses.id, course));
    expect(included.map((item) => item.course?.code)).toEqual([code?.code, code?.code]);
    expect(included.map((item) => item.curriculumSubjects?.length)).toEqual([1, 0]);
  });

  it('allows an include only to callers who may read it', () => {
    expect(() => window({ include: 'course,curriculumSubjects' }, caller('teacher'))).not.toThrow();
    expect(() => window({ include: 'curriculumSubjects' }, caller('applicant'))).toThrow(UnprocessableEntityException);
  });
});
