import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { termsList } from './terms.list.js';
import { type CreateTermInput, TermsRepository } from './terms.repository.js';

describe('TermsRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: TermsRepository;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const first = (overrides: Partial<CreateTermInput> = {}): CreateTermInput => ({
    schoolYear: 2026,
    term: 'first',
    startsOn: '2026-08-10',
    endsOn: '2026-12-18',
    ...overrides,
  });
  const midyear = (overrides: Partial<CreateTermInput> = {}): CreateTermInput =>
    first({ term: 'midyear', startsOn: '2027-06-01', endsOn: '2027-07-20', ...overrides });

  const window = (raw: Record<string, string>) => termsList.window(termsList.schema.parse(raw), caller('registrar'));
  const listed = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(window(raw)))).map(({ schoolYear, term }) => `${schoolYear} ${term}`);
  const termEvents = async () =>
    (await auditEntries(testDatabase.database))
      .filter((entry) => entry.subjectType === 'term')
      .map(({ subjectId, event }) => [subjectId, event]);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new TermsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a term that is not current and has no limit by default', async () => {
    const created = await repository.create(first());

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      schoolYear: 2026,
      term: 'first',
      startsOn: '2026-08-10',
      endsOn: '2026-12-18',
      defaultUnitLimit: null,
      isCurrent: false,
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it('gives a midyear term the 6-unit default, and clears it when the term changes', async () => {
    const { id } = await repository.create(midyear());
    await expect(repository.findById(id)).resolves.toMatchObject({ defaultUnitLimit: 6 });

    await expect(repository.update({ id, term: 'second' })).resolves.toMatchObject({
      term: 'second',
      defaultUnitLimit: null,
    });
    await expect(repository.update({ id, term: 'midyear' })).resolves.toMatchObject({
      defaultUnitLimit: 6,
    });
    await expect(repository.update({ id, term: 'second', defaultUnitLimit: 18 })).resolves.toMatchObject({
      defaultUnitLimit: 18,
    });
    await expect(repository.create(midyear({ schoolYear: 2027, defaultUnitLimit: 9 }))).resolves.toMatchObject({
      defaultUnitLimit: 9,
    });
  });

  it('checks the dates against the stored ones on update', async () => {
    const { id } = await repository.create(first());

    await expect(repository.update({ id, endsOn: '2026-08-10' })).rejects.toThrow(UnprocessableEntityException);
    await expect(repository.update({ id, startsOn: '2027-01-01' })).rejects.toThrow(UnprocessableEntityException);
    await expect(repository.update({ id, startsOn: '2026-08-17' })).resolves.toMatchObject({
      startsOn: '2026-08-17',
    });
  });

  it('refuses a second term of the same kind in a school year', async () => {
    await repository.create(first());
    const { id } = await repository.create(first({ schoolYear: 2027 }));

    await expect(repository.create(first())).rejects.toThrow(ConflictException);
    await expect(repository.update({ id, schoolYear: 2026 })).rejects.toThrow(ConflictException);
  });

  it('lists the newest school year first, then the latest start, with filters', async () => {
    await repository.create(first({ schoolYear: 2025, startsOn: '2025-08-11', endsOn: '2025-12-19' }));
    await repository.create(first());
    await repository.create(first({ term: 'second', startsOn: '2027-01-11', endsOn: '2027-05-21' }));
    const { id } = await repository.create(midyear());
    await repository.setCurrent(id);

    await expect(listed({})).resolves.toEqual(['2026 midyear', '2026 second', '2026 first', '2025 first']);
    await expect(listed({ 'filter[schoolYear]': '2025' })).resolves.toEqual(['2025 first']);
    await expect(listed({ 'filter[term]': 'first', sort: 'schoolYear' })).resolves.toEqual([
      '2025 first',
      '2026 first',
    ]);
    await expect(listed({ 'filter[isCurrent]': 'true' })).resolves.toEqual(['2026 midyear']);
    expect(() => window({ 'filter[term]': 'summer' })).toThrow('invalid_value');
  });

  it('sets one current term, unsetting the previous one', async () => {
    const a = await repository.create(first());
    const b = await repository.create(first({ term: 'second', startsOn: '2027-01-11', endsOn: '2027-05-21' }));

    await expect(repository.setCurrent(a.id)).resolves.toMatchObject({ isCurrent: true });
    await expect(repository.setCurrent(b.id)).resolves.toMatchObject({ isCurrent: true });
    await expect(repository.findById(a.id)).resolves.toMatchObject({ isCurrent: false });
    // Already current: nothing changes, nothing is logged.
    await expect(repository.setCurrent(b.id)).resolves.toMatchObject({ isCurrent: true });

    await expect(termEvents()).resolves.toEqual([
      [a.id, 'created'],
      [b.id, 'created'],
      [a.id, 'current-set'],
      [a.id, 'current-unset'],
      [b.id, 'current-set'],
    ]);
  });

  it('refuses to delete the current term', async () => {
    const { id } = await repository.create(first());
    await repository.setCurrent(id);

    await expect(repository.delete(id)).rejects.toThrow(RuleViolation);
    await expect(repository.findById(id)).resolves.not.toBeNull();
  });

  it('deletes a term for good, and logs it', async () => {
    const { id } = await repository.create(first());

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(termEvents()).resolves.toEqual([
      [id, 'created'],
      [id, 'deleted'],
    ]);
  });

  it('logs nothing for an update that changes nothing', async () => {
    const created = await repository.create(midyear());

    await expect(repository.update({ id: created.id, term: 'midyear', defaultUnitLimit: 6 })).resolves.toEqual(created);
    await expect(termEvents()).resolves.toEqual([[created.id, 'created']]);
  });

  it('reports a missing term', async () => {
    await expect(repository.update({ id: missingId, schoolYear: 2030 })).resolves.toBeNull();
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.setCurrent(missingId)).resolves.toBeNull();
  });

  it('refuses to delete a term something references', async () => {
    const { id } = await repository.create(first());
    await testDatabase.database.$client.exec(
      'create table term_children (term_id text references terms(id) on delete restrict)',
    );
    await testDatabase.database.$client.exec(`insert into term_children values ('${id}')`);

    try {
      await expect(repository.delete(id)).rejects.toThrow('The term is still in use and cannot be deleted.');
    } finally {
      await testDatabase.database.$client.exec('drop table term_children');
    }
  });
});
