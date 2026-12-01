import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import type { RequisiteTypeEnum } from '../../lib/enums/requisite-type.js';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { seedCourse, seedSubject, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { defined } from '../../lib/utils.js';
import { CurriculaRepository } from '../curricula.repository.js';
import { type AddCurriculumSubjectInput, CurriculumSubjectsRepository } from './curriculum-subjects.repository.js';

describe('CurriculumSubjectsRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let curricula: CurriculaRepository;
  let repository: CurriculumSubjectsRepository;
  let curriculum: string;

  const missingId = '00000000-0000-4000-8000-000000000000';

  const placement = async (overrides: Partial<AddCurriculumSubjectInput> = {}, into = curriculum) => {
    const added = await repository.add(into, {
      subjectId: overrides.subjectId ?? (await seedSubject(testDatabase.database)),
      yearLevel: 'first',
      term: 'first',
      category: 'major',
      ...overrides,
    });
    return defined(added).id;
  };
  const link = (from: string, to: string, type: RequisiteTypeEnum = 'prerequisite') =>
    repository.addRequisite(curriculum, from, { requisiteId: to, type });
  const invalid = expect.any(UnprocessableEntityException) as unknown;
  const rule = (code: string) => expect.objectContaining({ rule: code }) as unknown;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    curricula = new CurriculaRepository(testDatabase.database, audit);
    repository = new CurriculumSubjectsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    const courseId = await seedCourse(testDatabase.database);
    curriculum = (await curricula.create({ courseId, intakeSchoolYear: 2027 })).id;
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('adds a subject once, in curriculum order, with the subject and its requisites', async () => {
    const subjectId = await seedSubject(testDatabase.database, { code: 'CS 101' });
    const later = await placement({ yearLevel: 'second', term: 'first' });
    const added = await repository.add(curriculum, {
      subjectId,
      yearLevel: 'first',
      term: 'midyear',
      category: 'general-education',
    });

    expect(added).toMatchObject({
      curriculumId: curriculum,
      subjectId,
      subject: { id: subjectId, code: 'CS 101' },
      yearLevel: 'first',
      term: 'midyear',
      category: 'general-education',
      requisites: [],
    });
    await expect(
      repository.add(curriculum, { subjectId, yearLevel: 'third', term: 'first', category: 'major' }),
    ).rejects.toThrow(ConflictException);

    const listed = await repository.findAll(curriculum);
    expect(listed?.map((item) => item.id)).toEqual([added?.id, later]);
    await expect(repository.findAll(missingId)).resolves.toBeNull();
    await expect(repository.findById(curriculum, missingId)).resolves.toBeNull();
  });

  it('refuses a missing or deactivated subject', async () => {
    await expect(placement({ subjectId: missingId })).rejects.toThrow(UnprocessableEntityException);

    const inactive = await seedSubject(testDatabase.database, { deactivated: true });
    await expect(placement({ subjectId: inactive })).rejects.toEqual(rule('record-deactivated'));
  });

  it('updates the placement and logs each change with the curriculum', async () => {
    const id = await placement();

    await expect(
      repository.update(curriculum, id, { yearLevel: 'fourth', category: 'general-education' }),
    ).resolves.toMatchObject({ yearLevel: 'fourth', term: 'first', category: 'general-education' });
    await expect(repository.update(curriculum, missingId, { term: 'second' })).resolves.toBeNull();
    await expect(repository.update(missingId, id, { term: 'second' })).resolves.toBeNull();

    const entries = (await auditEntries(testDatabase.database)).filter(
      (entry) => entry.subjectType === 'curriculum-subject',
    );
    expect(entries.map(({ event }) => event)).toEqual(['created', 'updated']);
    expect(entries[1]?.properties).toEqual({ curriculumId: curriculum });
  });

  it('changes nothing in a proposed or published curriculum', async () => {
    const id = await placement();
    const other = await placement();
    const user = await seedUser(testDatabase.database);
    await curricula.propose(curriculum, user);

    await expect(placement()).rejects.toEqual(rule('curriculum-not-draft'));
    await expect(repository.update(curriculum, id, { term: 'second' })).rejects.toEqual(rule('curriculum-not-draft'));
    await expect(link(id, other)).rejects.toEqual(rule('curriculum-not-draft'));

    await curricula.publish(curriculum, user);
    await expect(repository.remove(curriculum, id)).rejects.toEqual(rule('curriculum-locked'));
    await expect(link(id, other)).rejects.toEqual(rule('curriculum-locked'));
    await expect(placement()).rejects.toThrow(RuleViolation);
  });

  it('adds and removes requisites', async () => {
    const intro = await placement();
    const lab = await placement();
    const advanced = await placement({ yearLevel: 'second' });

    await link(advanced, intro);
    await expect(link(advanced, lab, 'corequisite')).resolves.toMatchObject({
      requisites: [
        { requisiteId: intro, type: 'prerequisite' },
        { requisiteId: lab, type: 'corequisite' },
      ],
    });

    await expect(repository.removeRequisite(curriculum, advanced, lab)).resolves.toBe(true);
    await expect(repository.removeRequisite(curriculum, advanced, lab)).resolves.toBe(false);
    await expect(repository.findById(curriculum, advanced)).resolves.toMatchObject({
      requisites: [{ requisiteId: intro, type: 'prerequisite' }],
    });
    expect(
      (await auditEntries(testDatabase.database))
        .filter((entry) => entry.subjectType === 'curriculum-requisite')
        .map(({ event }) => event),
    ).toEqual(['created', 'created', 'deleted']);
  });

  it('refuses invalid requisites', async () => {
    const a = await placement();
    const b = await placement();
    const c = await placement();
    const courseId = await seedCourse(testDatabase.database);
    const elsewhere = (await curricula.create({ courseId, intakeSchoolYear: 2027 })).id;
    const foreign = await placement({}, elsewhere);

    // Not in this curriculum, or itself.
    await expect(link(a, foreign)).rejects.toEqual(invalid);
    await expect(link(a, a)).rejects.toEqual(invalid);
    // Already linked, either way, whatever the type.
    await link(b, a);
    await expect(link(b, a, 'corequisite')).rejects.toEqual(invalid);
    await expect(link(a, b, 'corequisite')).rejects.toEqual(invalid);
    // A cycle through another subject.
    await link(c, b);
    await expect(link(a, c)).rejects.toEqual(invalid);
    // A corequisite isn't part of the prerequisite graph.
    await expect(link(a, c, 'corequisite')).resolves.not.toBeNull();
    // A missing curriculum subject is a 404.
    await expect(link(missingId, a)).resolves.toBeNull();
  });

  it('refuses to remove a subject another one requires', async () => {
    const intro = await placement();
    const advanced = await placement();
    await link(advanced, intro);

    await expect(repository.remove(curriculum, intro)).rejects.toEqual(rule('curriculum-subject-required'));
    // Removing the dependent takes its requisites with it.
    await expect(repository.remove(curriculum, advanced)).resolves.toBe(true);
    await expect(repository.remove(curriculum, intro)).resolves.toBe(true);
    await expect(repository.remove(curriculum, intro)).resolves.toBe(false);
    await expect(repository.findAll(curriculum)).resolves.toEqual([]);
  });
});
