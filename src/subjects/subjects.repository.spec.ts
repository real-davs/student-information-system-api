import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { DepartmentsRepository } from '../departments/departments.repository.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { subjectsList } from './subjects.list.js';
import { type CreateSubjectInput, SubjectsRepository } from './subjects.repository.js';

describe('SubjectsRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let departments: DepartmentsRepository;
  let repository: SubjectsRepository;
  let dit: string;
  let dom: string;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const prog = (overrides: Partial<CreateSubjectInput> = {}): CreateSubjectInput => ({
    departmentId: dit,
    code: 'IT101',
    title: 'Introduction to Programming',
    lectureUnits: 2,
    laboratoryUnits: 1,
    ...overrides,
  });

  const window = (raw: Record<string, string>) =>
    subjectsList.window(subjectsList.schema.parse(raw), caller('registrar'));
  const codes = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(window(raw)))).map((subject) => subject.code);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    departments = new DepartmentsRepository(testDatabase.database, audit);
    repository = new SubjectsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    dit = (await departments.create({ code: 'DIT', name: 'Department of Information Technology' })).id;
    dom = (await departments.create({ code: 'DOM', name: 'Department of Management' })).id;
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a subject, computing units and counting toward load by default', async () => {
    const created = await repository.create(prog());

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      departmentId: dit,
      code: 'IT101',
      title: 'Introduction to Programming',
      lectureUnits: 2,
      laboratoryUnits: 1,
      units: 3,
      countsTowardLoad: true,
      deactivatedAt: null,
      deletedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it('keeps units equal to lecture plus laboratory, in tenths', async () => {
    const { id } = await repository.create(prog({ lectureUnits: 0.1, laboratoryUnits: 0.2 }));
    await expect(repository.findById(id)).resolves.toMatchObject({ units: 0.3 });

    await expect(repository.update({ id, lectureUnits: 2.5 })).resolves.toMatchObject({
      lectureUnits: 2.5,
      laboratoryUnits: 0.2,
      units: 2.7,
    });
    await expect(repository.update({ id, laboratoryUnits: 0 })).resolves.toMatchObject({
      units: 2.5,
    });
    await expect(repository.update({ id, lectureUnits: 0 })).rejects.toThrow(UnprocessableEntityException);
    await expect(repository.create(prog({ code: 'X', lectureUnits: 0, laboratoryUnits: 0 }))).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('lists a shared subject under every department filter', async () => {
    await repository.create(prog());
    await repository.create(prog({ code: 'MGT101', title: 'Principles of Management', departmentId: dom }));
    await repository.create(
      prog({ code: 'PE1', title: 'Physical Education 1', departmentId: null, countsTowardLoad: false }),
    );

    await expect(codes({ 'filter[departmentId]': dit })).resolves.toEqual(['IT101', 'PE1']);
    await expect(codes({ 'filter[departmentId]': dom })).resolves.toEqual(['MGT101', 'PE1']);
    await expect(codes({ 'filter[countsTowardLoad]': 'false' })).resolves.toEqual(['PE1']);
    await expect(codes({ 'filter[countsTowardLoad]': 'true' })).resolves.toEqual(['IT101', 'MGT101']);
    await expect(codes({ 'filter[title]': 'education' })).resolves.toEqual(['PE1']);
    await expect(codes({ 'filter[code]': 'it101' })).resolves.toEqual(['IT101']);
    await expect(codes({ sort: '-units,code' })).resolves.toEqual(['IT101', 'MGT101', 'PE1']);
  });

  it('refuses a missing or deactivated department, on create and on a move', async () => {
    await expect(repository.create(prog({ departmentId: missingId }))).rejects.toThrow(UnprocessableEntityException);
    await departments.deactivate(dom);
    await expect(repository.create(prog({ departmentId: dom }))).rejects.toThrow(RuleViolation);

    const { id } = await repository.create(prog());
    await expect(repository.update({ id, departmentId: dom })).rejects.toThrow(RuleViolation);
    // Sharing it needs no department.
    await expect(repository.update({ id, departmentId: null })).resolves.toMatchObject({
      departmentId: null,
    });
  });

  it('refuses a duplicate code, even of a soft-deleted subject', async () => {
    const { id } = await repository.create(prog());
    await repository.delete(id);

    await expect(repository.create(prog())).rejects.toThrow(ConflictException);
  });

  it('runs the lifecycle: soft delete, restore, force delete, deactivate', async () => {
    const { id } = await repository.create(prog());

    await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);
    await expect(repository.deactivate(id)).resolves.toMatchObject({
      deactivatedAt: expect.any(String) as unknown,
    });
    await expect(codes({ 'filter[status]': 'deactivated' })).resolves.toEqual(['IT101']);
    await expect(repository.activate(id)).resolves.toMatchObject({ deactivatedAt: null });

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(repository.deactivate(id)).resolves.toBeNull();
    await expect(repository.restore(id)).resolves.toMatchObject({ deletedAt: null });
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toBe(true);

    expect(
      (await auditEntries(testDatabase.database))
        .filter((entry) => entry.subjectType === 'subject')
        .map(({ event, description }) => [event, description]),
    ).toEqual([
      ['created', 'Created subject'],
      ['deactivated', 'Deactivated subject'],
      ['activated', 'Activated subject'],
      ['deleted', 'Deleted subject'],
      ['restored', 'Restored subject'],
      ['deleted', 'Deleted subject'],
      ['force-deleted', 'Deleted subject for good'],
    ]);
  });

  it('logs nothing for a write that changes nothing', async () => {
    const { id } = await repository.create(prog());
    await repository.activate(id);
    await repository.restore(id);
    const deactivated = await repository.deactivate(id);
    await expect(repository.deactivate(id)).resolves.toEqual(deactivated);

    const events = (await auditEntries(testDatabase.database))
      .filter((entry) => entry.subjectType === 'subject')
      .map(({ event }) => event);
    expect(events).toEqual(['created', 'deactivated']);

    await repository.delete(id);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.activate(id)).resolves.toBeNull();
  });

  it('reports a missing subject', async () => {
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.restore(missingId)).resolves.toBeNull();
    await expect(repository.forceDelete(missingId)).resolves.toBe(false);
    await expect(repository.deactivate(missingId)).resolves.toBeNull();
    await expect(repository.activate(missingId)).resolves.toBeNull();
  });

  it('refuses to force delete a subject something references', async () => {
    const { id } = await repository.create(prog());
    await repository.delete(id);
    await testDatabase.database.$client.exec(
      'create table subject_children (subject_id text references subjects(id) on delete restrict)',
    );
    await testDatabase.database.$client.exec(`insert into subject_children values ('${id}')`);

    try {
      await expect(repository.forceDelete(id)).rejects.toThrow('The subject is still in use and cannot be deleted.');
    } finally {
      await testDatabase.database.$client.exec('drop table subject_children');
    }
  });
});
