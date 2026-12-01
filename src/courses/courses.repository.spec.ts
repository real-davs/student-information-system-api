import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { DepartmentsRepository } from '../departments/departments.repository.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { coursesList } from './courses.list.js';
import { CoursesRepository } from './courses.repository.js';

describe('CoursesRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let departments: DepartmentsRepository;
  let repository: CoursesRepository;
  let dit: string;
  let dom: string;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const bscs = () => ({
    departmentId: dit,
    code: 'BSCS',
    name: 'Bachelor of Science in Computer Science',
  });

  const registrar = caller('registrar');
  const window = (raw: Record<string, string>, user = registrar) =>
    coursesList.window(coursesList.schema.parse(raw), user);
  const codes = async (raw: Record<string, string>, activeOnly = false) =>
    (await rows(repository.findAll(window(raw), { activeOnly }))).map((course) => course.code);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    departments = new DepartmentsRepository(testDatabase.database, audit);
    repository = new CoursesRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    dit = (await departments.create({ code: 'DIT', name: 'Department of Information Technology' })).id;
    dom = (await departments.create({ code: 'DOM', name: 'Department of Management' })).id;
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a course', async () => {
    const created = await repository.create(bscs());

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      ...bscs(),
      deactivatedAt: null,
      deletedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it('refuses a missing or deactivated department, on create and on a move', async () => {
    await expect(repository.create({ ...bscs(), departmentId: missingId })).rejects.toThrow(
      UnprocessableEntityException,
    );
    const { id } = await repository.create(bscs());
    await departments.deactivate(dom);

    await expect(repository.create({ ...bscs(), code: 'BSBA', departmentId: dom })).rejects.toMatchObject({
      rule: 'record-deactivated',
    });
    await expect(repository.update({ id, departmentId: dom })).rejects.toThrow(RuleViolation);

    // A course already in a deactivated department can still be edited.
    await departments.deactivate(dit);
    await expect(repository.update({ id, name: 'Bachelor of Science in CS' })).resolves.toMatchObject({
      name: 'Bachelor of Science in CS',
    });
  });

  it('refuses a duplicate code, even of a soft-deleted course', async () => {
    const { id } = await repository.create(bscs());
    await repository.delete(id);

    await expect(repository.create(bscs())).rejects.toThrow(
      new ConflictException('A course with this code already exists, possibly deleted. Restore that record instead.'),
    );
  });

  it('hides a soft-deleted course, and shows it with filter[trashed]', async () => {
    const { id } = await repository.create(bscs());

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(codes({})).resolves.toEqual([]);
    await expect(codes({ 'filter[trashed]': 'only' })).resolves.toEqual(['BSCS']);
    await expect(repository.update({ id, name: 'Bachelor of Arts' })).resolves.toBeNull();

    await expect(repository.restore(id)).resolves.toMatchObject({ deletedAt: null });
    await expect(repository.restore(missingId)).resolves.toBeNull();
  });

  it('force deletes only a soft-deleted course', async () => {
    const { id } = await repository.create(bscs());

    await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toBe(true);
    await expect(repository.forceDelete(id)).resolves.toBe(false);
  });

  it('keeps a department with courses from being force deleted', async () => {
    const { id } = await repository.create(bscs());
    await departments.delete(dit);

    await expect(departments.forceDelete(dit)).rejects.toThrow('still in use');
    await repository.delete(id);
    await repository.forceDelete(id);
    await expect(departments.forceDelete(dit)).resolves.toEqual({ logoKey: null });
  });

  it('deactivates and activates; activeOnly hides deactivated courses', async () => {
    const { id } = await repository.create(bscs());
    await repository.create({ ...bscs(), code: 'BSIT', name: 'Bachelor of Science in IT' });

    const deactivated = await repository.deactivate(id);
    expect(deactivated?.deactivatedAt).toEqual(expect.any(String));
    await expect(repository.deactivate(id)).resolves.toEqual(deactivated);

    await expect(codes({ 'filter[status]': 'deactivated' })).resolves.toEqual(['BSCS']);
    await expect(codes({}, true)).resolves.toEqual(['BSIT']);
    await expect(repository.findById(id, { activeOnly: true })).resolves.toBeNull();
    await expect(repository.findById(id)).resolves.not.toBeNull();

    await expect(repository.activate(id)).resolves.toMatchObject({ deactivatedAt: null });
    await expect(repository.activate(missingId)).resolves.toBeNull();
  });

  it('filters and sorts', async () => {
    await repository.create(bscs());
    await repository.create({
      departmentId: dom,
      code: 'BSBA',
      name: 'Bachelor of Science in Business Administration',
    });
    await repository.create({ departmentId: dit, code: 'ACT', name: 'Associate in Computer Technology' });

    await expect(codes({})).resolves.toEqual(['ACT', 'BSBA', 'BSCS']);
    await expect(codes({ sort: '-name' })).resolves.toEqual(['BSCS', 'BSBA', 'ACT']);
    await expect(codes({ 'filter[departmentId]': dit })).resolves.toEqual(['ACT', 'BSCS']);
    await expect(codes({ 'filter[code]': 'bsba' })).resolves.toEqual(['BSBA']);
    await expect(codes({ 'filter[name]': 'COMPUTER' })).resolves.toEqual(['ACT', 'BSCS']);
  });

  it('logs every write under the course', async () => {
    const causerId = await seedUser(testDatabase.database);
    const { id } = await asUser(causerId, () => repository.create(bscs()));
    await repository.update({ id, departmentId: dom });
    await repository.deactivate(id);
    await repository.activate(id);
    await repository.delete(id);
    await repository.restore(id);
    await repository.delete(id);
    await repository.forceDelete(id);

    const entries = (await auditEntries(testDatabase.database)).filter((entry) => entry.subjectType === 'course');
    expect(entries.map(({ event, description }) => [event, description])).toEqual([
      ['created', 'Created course'],
      ['updated', 'Updated course'],
      ['deactivated', 'Deactivated course'],
      ['activated', 'Activated course'],
      ['deleted', 'Deleted course'],
      ['restored', 'Restored course'],
      ['deleted', 'Deleted course'],
      ['force-deleted', 'Deleted course for good'],
    ]);
    expect(entries[0]).toMatchObject({ subjectId: id, causerId });
    expect(entries[1]?.changes).toEqual({
      old: { departmentId: dit },
      attributes: { departmentId: dom },
    });
  });

  it('logs nothing for a write that changes nothing', async () => {
    const { id } = await repository.create(bscs());
    await repository.activate(id);
    await repository.restore(id);
    await repository.deactivate(id);
    await repository.deactivate(id);

    const events = (await auditEntries(testDatabase.database))
      .filter((entry) => entry.subjectType === 'course')
      .map(({ event }) => event);
    expect(events).toEqual(['created', 'deactivated']);

    await repository.delete(id);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.deactivate(id)).resolves.toBeNull();
    await expect(repository.activate(id)).resolves.toBeNull();
  });

  it('reports a missing course', async () => {
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.restore(missingId)).resolves.toBeNull();
    await expect(repository.forceDelete(missingId)).resolves.toBe(false);
    await expect(repository.deactivate(missingId)).resolves.toBeNull();
  });
});
