import { ConflictException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../tests/helpers/list.js';
import { seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { departments } from '../database/schemas/catalog/department.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { TeachersRepository } from '../teachers/teachers.repository.js';
import { departmentsList } from './departments.list.js';
import { DepartmentsRepository } from './departments.repository.js';
import { placeholderDepartments, seedDepartments } from './departments.seed.js';

describe('DepartmentsRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: DepartmentsRepository;

  const dit = { code: 'DIT', name: 'Department of Information Technology' };
  const dom = { code: 'DOM', name: 'Department of Management', officeLocation: 'Room 201' };
  const missingId = '00000000-0000-4000-8000-000000000000';

  const registrar = caller('registrar');
  const window = (raw: Record<string, string>, user = registrar) =>
    departmentsList.window(departmentsList.schema.parse(raw), user);
  const codes = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(window(raw)))).map((department) => department.code);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new DepartmentsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a department and returns it without the logo path', async () => {
    const created = await repository.create(dom);

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      code: 'DOM',
      name: 'Department of Management',
      headUserId: null,
      officeLocation: 'Room 201',
      hasLogo: false,
      deactivatedAt: null,
      deletedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: { ...created, head: null },
      logoKey: null,
    });
  });

  it('refuses a duplicate code or name, even of a soft-deleted department', async () => {
    const { id } = await repository.create(dit);
    await repository.delete(id);

    await expect(repository.create({ ...dit, name: 'Another Department' })).rejects.toThrow(
      new ConflictException(
        'A department with this code already exists, possibly deleted. Restore that record instead.',
      ),
    );
    await expect(repository.create({ ...dit, code: 'NEW' })).rejects.toThrow(/this name/);
    const other = await repository.create(dom);
    await expect(repository.update({ id: other.id, code: 'DIT' })).rejects.toThrow(ConflictException);
  });

  it('hides a soft-deleted department from lookups, lists and writes', async () => {
    const { id } = await repository.create(dit);
    await repository.create(dom);

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);

    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(codes({})).resolves.toEqual(['DOM']);
    await expect(repository.update({ id, name: 'Renamed Department' })).resolves.toBeNull();
    await expect(repository.deactivate(id)).resolves.toBeNull();
    await expect(repository.replaceLogo(id, 'department-logos/a.png')).resolves.toBeNull();
  });

  it('shows soft-deleted departments with filter[trashed], to those who may restore', async () => {
    const { id } = await repository.create(dit);
    await repository.create(dom);
    await repository.delete(id);

    await expect(codes({ 'filter[trashed]': 'with' })).resolves.toEqual(['DIT', 'DOM']);
    await expect(codes({ 'filter[trashed]': 'only' })).resolves.toEqual(['DIT']);
    expect(() => window({ 'filter[trashed]': 'with' }, caller('teacher'))).toThrow('Validation failed');
  });

  it('restores a soft-deleted department', async () => {
    const { id } = await repository.create(dit);
    await repository.delete(id);

    await expect(repository.restore(id)).resolves.toMatchObject({ id, deletedAt: null });
    await expect(repository.findById(id)).resolves.not.toBeNull();
    await expect(repository.restore(missingId)).resolves.toBeNull();
  });

  it('force deletes only a soft-deleted department, returning its logo key', async () => {
    const { id } = await repository.create(dit);
    await repository.replaceLogo(id, 'department-logos/a.png');

    await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toEqual({
      logoKey: 'department-logos/a.png',
    });
    await expect(repository.forceDelete(id)).resolves.toBeUndefined();
    await expect(codes({ 'filter[trashed]': 'with' })).resolves.toEqual([]);
  });

  it('refuses to force delete a department something references', async () => {
    const { id } = await repository.create(dit);
    await repository.delete(id);
    // Courses, subjects and teachers come later: a child table stands in for them.
    await testDatabase.database.$client.exec(
      'create table department_children (department_id text references departments(id) on delete restrict)',
    );
    await testDatabase.database.$client.exec(`insert into department_children values ('${id}')`);

    try {
      await expect(repository.forceDelete(id)).rejects.toThrow('The department is still in use and cannot be deleted.');
    } finally {
      await testDatabase.database.$client.exec('drop table department_children');
    }
  });

  it('deactivates and activates, keeping the first deactivation time', async () => {
    const { id } = await repository.create(dit);

    const deactivated = await repository.deactivate(id);
    expect(deactivated?.deactivatedAt).toEqual(expect.any(String));
    await expect(repository.deactivate(id)).resolves.toEqual(deactivated);
    await expect(codes({ 'filter[status]': 'deactivated' })).resolves.toEqual(['DIT']);

    await expect(repository.activate(id)).resolves.toMatchObject({ deactivatedAt: null });
    await expect(codes({ 'filter[status]': 'active' })).resolves.toEqual(['DIT']);
    await expect(repository.activate(missingId)).resolves.toBeNull();
  });

  it('replaces the logo and hands back the old key', async () => {
    const { id } = await repository.create(dit);

    await expect(repository.replaceLogo(id, 'department-logos/a.png')).resolves.toEqual({
      record: expect.objectContaining({ hasLogo: true }) as unknown,
      oldLogoKey: null,
    });
    await expect(repository.replaceLogo(id, 'department-logos/b.png')).resolves.toMatchObject({
      oldLogoKey: 'department-logos/a.png',
    });
    await expect(repository.findById(id)).resolves.toMatchObject({
      logoKey: 'department-logos/b.png',
    });
  });

  it('filters, sorts and includes the head', async () => {
    const headUserId = await seedUser(testDatabase.database);
    const { id } = await repository.create(dit);
    await repository.create(dom);
    await repository.create({ code: 'TED', name: 'Teacher Education Department' });
    // Set directly: assign-head comes with T11.
    await testDatabase.database.update(departments).set({ headUserId }).where(eq(departments.id, id));

    await expect(codes({ sort: '-code' })).resolves.toEqual(['TED', 'DOM', 'DIT']);
    await expect(codes({ sort: 'name' })).resolves.toEqual(['DIT', 'DOM', 'TED']);
    await expect(codes({ 'filter[code]': 'dom' })).resolves.toEqual(['DOM']);
    await expect(codes({ 'filter[name]': 'EDUCATION' })).resolves.toEqual(['TED']);

    const [withHead, withoutHead] = await rows(repository.findAll(window({ include: 'head' })));
    expect(withHead?.head).toEqual({ id: headUserId, name: 'Seed' });
    expect(withoutHead?.head).toBeNull();
    const [plain] = await rows(repository.findAll(everything()));
    expect(plain).not.toHaveProperty('head');
  });

  it('seeds the placeholders once', async () => {
    await expect(seedDepartments(repository)).resolves.toEqual(['DIT', 'DOM', 'TED', 'DAS']);
    await expect(seedDepartments(repository)).resolves.toEqual([]);
    await expect(codes({})).resolves.toEqual(placeholderDepartments.map((department) => department.code).toSorted());
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs every write under the department, never the logo path', async () => {
      const causerId = await seedUser(testDatabase.database);
      const { id } = await asUser(causerId, () => repository.create(dit));
      await repository.update({ id, name: 'Department of IT Studies' });
      await repository.replaceLogo(id, 'department-logos/a.png');
      await repository.replaceLogo(id, 'department-logos/b.png');
      await repository.deactivate(id);
      await repository.deactivate(id);
      await repository.activate(id);
      await repository.delete(id);
      await repository.restore(id);
      await repository.restore(id);
      await repository.delete(id);
      await repository.forceDelete(id);

      expect((await entries()).map(({ event, description }) => [event, description])).toEqual([
        ['created', 'Created department'],
        ['updated', 'Updated department'],
        ['updated', 'Added department logo'],
        ['updated', 'Replaced department logo'],
        ['deactivated', 'Deactivated department'],
        ['activated', 'Activated department'],
        ['deleted', 'Deleted department'],
        ['restored', 'Restored department'],
        ['deleted', 'Deleted department'],
        ['force-deleted', 'Deleted department for good'],
      ]);
      expect((await entries())[0]).toMatchObject({ subjectType: 'department', subjectId: id, causerId });
      expect((await entries())[1]?.changes).toEqual({
        old: { name: dit.name },
        attributes: { name: 'Department of IT Studies' },
      });
      expect(JSON.stringify(await entries())).not.toContain('department-logos/');
    });
  });

  describe('head and tree', () => {
    let teachers: TeachersRepository;
    let number = 0;

    const teacher = (departmentId: string, firstName: string, lastName: string, position?: 'research-coordinator') =>
      teachers.create({
        firstName,
        lastName,
        email: `${firstName.toLowerCase()}@example.com`,
        departmentId,
        employeeNumber: `EMP-${(number += 1)}`,
        position,
      });

    beforeAll(() => {
      teachers = new TeachersRepository(testDatabase.database, audit);
    });

    it('refuses a teacher from another department, or no teacher at all', async () => {
      const ditId = (await repository.create(dit)).id;
      const domId = (await repository.create(dom)).id;
      const outsider = await teacher(domId, 'Pedro', 'Reyes');

      await expect(repository.assignHead(ditId, outsider.userId)).rejects.toMatchObject({
        rule: 'head-not-in-department',
      });
      await expect(repository.assignHead(ditId, await seedUser(testDatabase.database))).rejects.toThrow(RuleViolation);
      await expect(repository.assignHead(missingId, outsider.userId)).resolves.toBeNull();
    });

    it('replaces the head and updates both positions, with audit entries', async () => {
      const id = (await repository.create(dit)).id;
      const first = await teacher(id, 'Juan', 'Cruz');
      const second = await teacher(id, 'Maria', 'Santos', 'research-coordinator');

      await expect(repository.assignHead(id, first.userId)).resolves.toMatchObject({
        headUserId: first.userId,
        head: { id: first.userId, name: 'Juan Cruz' },
      });
      await expect(teachers.findById(first.id)).resolves.toMatchObject({ position: 'department-head' });

      await repository.assignHead(id, second.userId);
      await expect(teachers.findById(first.id)).resolves.toMatchObject({ position: null });
      await expect(teachers.findById(second.id)).resolves.toMatchObject({ position: 'department-head' });
      expect((await repository.findById(id))?.record.headUserId).toBe(second.userId);

      // The current head again changes nothing.
      const before = (await auditEntries(testDatabase.database)).length;
      await repository.assignHead(id, second.userId);
      expect(await auditEntries(testDatabase.database)).toHaveLength(before);

      const heads = (await auditEntries(testDatabase.database)).filter((entry) => entry.event === 'head-assigned');
      expect(heads.map((entry) => entry.changes)).toEqual([
        { old: { headUserId: null }, attributes: { headUserId: first.userId } },
        { old: { headUserId: first.userId }, attributes: { headUserId: second.userId } },
      ]);
      const positions = (await auditEntries(testDatabase.database)).filter(
        (entry) => entry.subjectType === 'teacher' && entry.event === 'updated',
      );
      expect(positions.map((entry) => [entry.subjectId, entry.changes])).toEqual([
        [first.id, { old: { position: null }, attributes: { position: 'department-head' } }],
        [first.id, { old: { position: 'department-head' }, attributes: { position: null } }],
        [second.id, { old: { position: 'research-coordinator' }, attributes: { position: 'department-head' } }],
      ]);
    });

    it('groups live teachers by position, then regular faculty, leaving out empty groups', async () => {
      const domId = (await repository.create(dom)).id;
      const ditId = (await repository.create(dit)).id;
      const ted = (await repository.create({ code: 'TED', name: 'Teacher Education Department' })).id;
      await repository.delete(ted);
      const head = await teacher(ditId, 'Juan', 'Cruz');
      await repository.assignHead(ditId, head.userId);
      const coordinator = await teacher(ditId, 'Maria', 'Santos', 'research-coordinator');
      const faculty = await teacher(ditId, 'Ana', 'Santos');
      const earlier = await teacher(ditId, 'Ben', 'Abad');
      const gone = await teacher(ditId, 'Gone', 'Away');
      await teachers.delete(gone.id);

      const member = ({ id, userId, name, employeeNumber }: typeof head) => ({
        id,
        userId,
        name,
        employeeNumber,
      });
      expect(await repository.tree()).toEqual([
        {
          id: ditId,
          code: 'DIT',
          name: dit.name,
          groups: [
            { position: 'department-head', teachers: [member(head)] },
            { position: 'research-coordinator', teachers: [member(coordinator)] },
            { position: null, teachers: [member(earlier), member(faculty)] },
          ],
        },
        { id: domId, code: 'DOM', name: dom.name, groups: [] },
      ]);
    });
  });
});
