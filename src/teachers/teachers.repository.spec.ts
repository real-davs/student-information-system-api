import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { departments } from '../database/schemas/catalog/department.js';
import { teachers } from '../database/schemas/catalog/teacher.js';
import { DepartmentsRepository } from '../departments/departments.repository.js';
import { UsersRepository } from '../users/users.repository.js';
import { teachersList } from './teachers.list.js';
import { type CreateTeacherInput, TeachersRepository } from './teachers.repository.js';

describe('TeachersRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let departmentsRepository: DepartmentsRepository;
  let users: UsersRepository;
  let repository: TeachersRepository;
  let dit: string;
  let dom: string;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const juan = (overrides: Partial<CreateTeacherInput> = {}): CreateTeacherInput => ({
    firstName: 'Juan',
    middleName: 'Santos',
    lastName: 'Dela Cruz',
    suffix: 'Jr.',
    email: 'juan@example.com',
    departmentId: dit,
    employeeNumber: 'EMP-001',
    ...overrides,
  });
  const maria = (overrides: Partial<CreateTeacherInput> = {}): CreateTeacherInput => ({
    firstName: 'Maria',
    lastName: 'Santos',
    email: 'maria@example.com',
    departmentId: dit,
    employeeNumber: 'EMP-002',
    ...overrides,
  });

  const registrar = caller('registrar');
  const numbers = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(teachersList.window(teachersList.schema.parse(raw), registrar)))).map(
      (teacher) => teacher.employeeNumber,
    );
  const headOf = async (departmentId: string) =>
    (await testDatabase.database.select().from(departments).where(eq(departments.id, departmentId)))[0]?.headUserId;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    departmentsRepository = new DepartmentsRepository(testDatabase.database, audit);
    users = new UsersRepository(testDatabase.database, audit);
    repository = new TeachersRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    dit = (await departmentsRepository.create({ code: 'DIT', name: 'Department of Information Technology' })).id;
    dom = (await departmentsRepository.create({ code: 'DOM', name: 'Department of Management' })).id;
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  describe('create', () => {
    it('creates the account, with the teacher role and the full name, and the teacher', async () => {
      const created = await repository.create(juan({ position: 'program-coordinator' }));

      expect(created).toEqual({
        id: expect.any(String) as unknown,
        userId: expect.any(String) as unknown,
        firstName: 'Juan',
        middleName: 'Santos',
        lastName: 'Dela Cruz',
        suffix: 'Jr.',
        name: 'Juan Santos Dela Cruz Jr.',
        email: 'juan@example.com',
        departmentId: dit,
        employeeNumber: 'EMP-001',
        position: 'program-coordinator',
        deactivatedAt: null,
        deletedAt: null,
      });
      await expect(users.findById(created.userId)).resolves.toMatchObject({
        name: 'Juan Santos Dela Cruz Jr.',
        roles: ['teacher'],
        emailVerifiedAt: null,
      });
      await expect(repository.findById(created.id)).resolves.toEqual(created);
      await expect(repository.findByUserId(created.userId)).resolves.toEqual(created);
    });

    it('refuses a missing or deactivated department', async () => {
      await expect(repository.create(juan({ departmentId: missingId }))).rejects.toThrow(UnprocessableEntityException);
      await departmentsRepository.deactivate(dit);
      await expect(repository.create(juan())).rejects.toMatchObject({ rule: 'record-deactivated' });
    });

    it('refuses department-head, and creates nothing', async () => {
      await expect(repository.create(juan({ position: 'department-head' }))).rejects.toMatchObject({
        rule: 'use-assign-head',
      });
      await expect(users.findByEmail('juan@example.com')).resolves.toBeNull();
    });

    it('refuses a taken employee number or email, leaving no account behind', async () => {
      await repository.create(juan());

      await expect(repository.create(maria({ employeeNumber: 'EMP-001' }))).rejects.toThrow(/employee number/);
      await expect(users.findByEmail('maria@example.com')).resolves.toBeNull();
      await expect(repository.create(maria({ email: 'JUAN@example.com' }))).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('changes one name part and rebuilds the account name', async () => {
      const { id, userId } = await repository.create(juan());

      const updated = await repository.update({ id, suffix: null, email: 'jdc@example.com' });

      expect(updated).toMatchObject({
        suffix: null,
        name: 'Juan Santos Dela Cruz',
        email: 'jdc@example.com',
      });
      await expect(users.findById(userId)).resolves.toMatchObject({
        name: 'Juan Santos Dela Cruz',
        email: 'jdc@example.com',
      });
    });

    it('checks the department it moves into, and refuses department-head', async () => {
      const { id } = await repository.create(juan());
      await departmentsRepository.deactivate(dom);

      await expect(repository.update({ id, departmentId: dom })).rejects.toMatchObject({
        rule: 'record-deactivated',
      });
      await expect(repository.update({ id, position: 'department-head' })).rejects.toMatchObject({
        rule: 'use-assign-head',
      });
      await expect(repository.update({ id: missingId, lastName: 'X' })).resolves.toBeNull();
    });

    it('clears the headship when the head moves or takes another position', async () => {
      const head = await repository.create(juan());
      await departmentsRepository.assignHead(dit, head.userId);

      // Keeping the position is fine.
      await expect(repository.update({ id: head.id, position: 'department-head' })).resolves.toMatchObject({
        position: 'department-head',
      });

      await expect(repository.update({ id: head.id, departmentId: dom })).resolves.toMatchObject({
        departmentId: dom,
        position: null,
      });
      expect(await headOf(dit)).toBeNull();

      const other = await repository.create(maria());
      await departmentsRepository.assignHead(dit, other.userId);
      await repository.update({ id: other.id, position: 'research-coordinator' });
      expect(await headOf(dit)).toBeNull();
    });
  });

  describe('lifecycle', () => {
    it('soft delete hides the teacher, deactivates the account and clears the headship', async () => {
      const { id, userId } = await repository.create(juan());
      await departmentsRepository.assignHead(dit, userId);

      const removed = await repository.delete(id);

      expect(removed?.account.changed).toBe(true);
      expect(removed?.teacher.position).toBeNull();
      await expect(repository.findById(id)).resolves.toBeNull();
      expect((await users.findById(userId))?.deactivatedAt).not.toBeNull();
      expect(await headOf(dit)).toBeNull();
      await expect(repository.delete(id)).resolves.toBeNull();
    });

    it('restore keeps the account deactivated', async () => {
      const { id } = await repository.create(juan());
      await repository.delete(id);

      const restored = await repository.restore(id);

      expect(restored).toMatchObject({ id, deletedAt: null });
      expect(restored?.deactivatedAt).not.toBeNull();
      await expect(repository.restore(missingId)).resolves.toBeNull();
    });

    it('force deletes only a soft-deleted teacher, and keeps the account', async () => {
      const { id, userId } = await repository.create(juan());

      await expect(repository.forceDelete(id)).rejects.toMatchObject({ rule: 'record-not-deleted' });
      await repository.delete(id);
      await expect(repository.forceDelete(id)).resolves.toBe(true);

      expect(await testDatabase.database.select().from(teachers).where(eq(teachers.id, id))).toEqual([]);
      await expect(users.findById(userId)).resolves.not.toBeNull();
    });
  });

  it('lists with filters, sorts and trashed', async () => {
    const first = await repository.create(juan());
    await repository.create(maria({ departmentId: dom, position: 'laboratory-custodian' }));
    const third = await repository.create(
      maria({ firstName: 'Ana', email: 'ana@example.com', employeeNumber: 'EMP-000' }),
    );
    await users.deactivate(third.userId);

    expect(await numbers({})).toEqual(['EMP-000', 'EMP-001', 'EMP-002']);
    expect(await numbers({ sort: 'lastName,firstName' })).toEqual(['EMP-001', 'EMP-000', 'EMP-002']);
    expect(await numbers({ 'filter[departmentId]': dom })).toEqual(['EMP-002']);
    expect(await numbers({ 'filter[position]': 'laboratory-custodian' })).toEqual(['EMP-002']);
    expect(await numbers({ 'filter[employeeNumber]': 'emp-001' })).toEqual(['EMP-001']);
    expect(await numbers({ 'filter[name]': 'santos' })).toEqual(['EMP-000', 'EMP-001', 'EMP-002']);
    expect(await numbers({ 'filter[email]': 'ANA@' })).toEqual(['EMP-000']);
    expect(await numbers({ 'filter[status]': 'deactivated' })).toEqual(['EMP-000']);
    expect(await numbers({ 'filter[status]': 'active' })).toEqual(['EMP-001', 'EMP-002']);

    await repository.delete(first.id);
    expect(await numbers({})).toEqual(['EMP-000', 'EMP-002']);
    expect(await numbers({ 'filter[trashed]': 'only' })).toEqual(['EMP-001']);
  });

  it('audits the teacher and its account', async () => {
    const { id, userId } = await repository.create(juan());
    await repository.update({ id, employeeNumber: 'EMP-100' });
    await repository.delete(id);
    await repository.restore(id);

    const entries = (await auditEntries(testDatabase.database)).filter(
      (entry) => entry.subjectId === id || entry.subjectId === userId,
    );
    expect(entries.map(({ subjectType, event }) => [subjectType, event])).toEqual([
      ['user', 'created'],
      ['teacher', 'created'],
      ['teacher', 'updated'],
      ['teacher', 'deleted'],
      ['user', 'deactivated'],
      ['teacher', 'restored'],
    ]);
    expect(entries[2]?.changes).toEqual({
      old: { employeeNumber: 'EMP-001' },
      attributes: { employeeNumber: 'EMP-100' },
    });
  });
});
