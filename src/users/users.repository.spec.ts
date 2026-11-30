import { ConflictException } from '@nestjs/common';
import { ZodError } from 'zod';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../tests/helpers/list.js';
import { seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { userRoles } from '../database/schemas/users/user-roles.js';
import { users } from '../database/schemas/users/user.js';
import { defined } from '../lib/utils.js';
import { usersList } from './users.list.js';
import { UsersRepository } from './users.repository.js';

describe('UsersRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: UsersRepository;

  const input = {
    name: 'Ada',
    email: 'ada@example.com',
    passwordHash: 'hashed',
  };
  const missingId = '00000000-0000-4000-8000-000000000000';

  const storedRows = () => testDatabase.database.select().from(users);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new UsersRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a user with a normalized email and no password in the result', async () => {
    const created = await repository.create({
      ...input,
      email: ' Ada@Example.com ',
    });

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      name: 'Ada',
      email: 'ada@example.com',
      emailVerifiedAt: null,
      deactivatedAt: null,
      roles: ['applicant'],
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([created]);
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    await expect(repository.findByEmail('ADA@example.com')).resolves.toEqual(created);
  });

  it('returns null for a user that does not exist', async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(repository.findByEmail('nobody@example.com')).resolves.toBeNull();
    await expect(repository.findCredentials('nobody@example.com')).resolves.toBeNull();
    await expect(repository.update({ id: missingId, name: 'Grace' })).resolves.toBeNull();
  });

  it('writes a new password hash to the database', async () => {
    const { id } = await repository.create(input);

    await repository.updatePasswordHash(id, 'new-hash');

    await expect(repository.findCredentials(input.email)).resolves.toMatchObject({
      user: { id },
      password: 'new-hash',
    });
  });

  it('verifies only while the user still has that address', async () => {
    const { id } = await repository.create(input);

    await expect(repository.markEmailVerified(id, 'old@example.com')).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toMatchObject({
      emailVerifiedAt: null,
    });

    await expect(repository.markEmailVerified(id, ' Ada@Example.com ')).resolves.toBe(true);
    await expect(repository.findById(id)).resolves.toMatchObject({
      emailVerifiedAt: expect.any(String) as unknown,
    });
  });

  it('answers a duplicate email with a conflict', async () => {
    await repository.create(input);
    const other = await repository.create({
      ...input,
      email: 'grace@example.com',
    });

    await expect(repository.create(input)).rejects.toThrow(ConflictException);
    await expect(repository.update({ id: other.id, email: input.email })).rejects.toThrow(ConflictException);
  });

  it('removes verification only when the email changes', async () => {
    const { id } = await repository.create({
      ...input,
      emailVerifiedAt: new Date(),
    });

    await expect(repository.update({ id, email: ' Ada@Example.com ' })).resolves.toMatchObject({
      emailVerifiedAt: expect.any(String) as unknown,
    });

    await expect(repository.update({ id, email: 'new@example.com' })).resolves.toMatchObject({
      email: 'new@example.com',
      emailVerifiedAt: null,
    });
  });

  it('returns the current user when there is nothing to update', async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id })).resolves.toEqual(created);
  });

  it('advances updatedAt on update', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T08:00:00.000Z'));
    const { id } = await repository.create(input);

    vi.setSystemTime(new Date('2026-11-27T09:00:00.000Z'));
    await repository.update({ id, name: 'Grace' });

    const [row] = await storedRows();
    expect(row?.updatedAt).toEqual(new Date('2026-11-27T09:00:00.000Z'));
  });

  it('creates a staff account with its roles and no password', async () => {
    const { id } = await repository.create({
      ...input,
      passwordHash: null,
      roles: ['registrar', 'teacher', 'registrar'],
    });

    await expect(repository.findById(id)).resolves.toMatchObject({
      roles: ['registrar', 'teacher'],
    });
    await expect(repository.findCredentials(input.email)).resolves.toMatchObject({ password: null });
  });

  it('deactivates and activates, reporting whether anything changed', async () => {
    const { id } = await repository.create(input);

    const deactivated = await repository.deactivate(id);
    expect(deactivated).toMatchObject({
      changed: true,
      user: { id, deactivatedAt: expect.any(String) as unknown },
    });
    // Deactivating again keeps the first time.
    await expect(repository.deactivate(id)).resolves.toEqual({
      changed: false,
      user: defined(deactivated).user,
    });

    await expect(repository.activate(id)).resolves.toMatchObject({
      changed: true,
      user: { deactivatedAt: null },
    });
    await expect(repository.activate(id)).resolves.toMatchObject({
      changed: false,
    });
    await expect(repository.deactivate(missingId)).resolves.toBeNull();
    await expect(repository.activate(missingId)).resolves.toBeNull();
  });

  it('stores no user or role when sign-up fails', async () => {
    await repository.create(input);

    await expect(repository.create(input)).rejects.toThrow(ConflictException);

    await expect(storedRows()).resolves.toHaveLength(1);
    await expect(testDatabase.database.select().from(userRoles)).resolves.toHaveLength(1);
  });

  it("rolls the user back when the role can't be saved", async () => {
    const client = testDatabase.database.$client;
    await client.exec(`
      create function no_roles() returns trigger language plpgsql as $$
        begin raise exception 'no roles'; end
      $$;
      create trigger no_roles before insert on user_roles for each row execute function no_roles();
    `);

    // Drizzle puts the driver's error in `cause`.
    await expect(repository.create(input)).rejects.toMatchObject({
      cause: { message: 'no roles' },
    });
    await client.exec('drop trigger no_roles on user_roles; drop function no_roles();');

    await expect(storedRows()).resolves.toEqual([]);
  });

  it("grants and revokes roles, listing each user's own", async () => {
    const ada = await repository.create(input);
    const grace = await repository.create({
      ...input,
      email: 'grace@example.com',
    });

    await repository.grantRole(ada.id, 'teacher');
    await repository.grantRole(ada.id, 'teacher');
    await repository.revokeRole(grace.id, 'applicant');

    await expect(repository.findById(ada.id)).resolves.toMatchObject({
      roles: ['applicant', 'teacher'],
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: ada.id,
          roles: ['applicant', 'teacher'],
        }),
        expect.objectContaining({ id: grace.id, roles: [] }),
      ]),
    );
  });

  it('filters by part of the email and by status', async () => {
    const names = ['Ada', 'Bea', 'Cleo'];
    const ids: string[] = [];
    for (const name of names) {
      const { id } = await repository.create({
        ...input,
        name,
        email: `${name}@${name === 'Cleo' ? 'school.edu' : 'example.com'}`,
      });
      ids.push(id);
    }
    await repository.deactivate(defined(ids[1]));
    const listed = (raw: Record<string, string>) =>
      repository
        .findAll(usersList.window(usersList.schema.parse(raw), caller('admin')))
        .then((page) => page.data.map((user) => user.name));

    await expect(listed({ 'filter[email]': 'EXAMPLE' })).resolves.toEqual(['Ada', 'Bea']);
    await expect(listed({ 'filter[status]': 'active' })).resolves.toEqual(['Ada', 'Cleo']);
    await expect(listed({ 'filter[status]': 'deactivated' })).resolves.toEqual(['Bea']);
    expect(() => usersList.schema.parse({ 'filter[status]': 'gone' })).toThrow(ZodError);
  });

  it('pages by name and filters by a role held', async () => {
    for (const name of ['Cleo', 'Ada', 'Bea']) {
      const { id } = await repository.create({
        ...input,
        name,
        email: `${name}@example.com`,
      });
      if (name !== 'Bea') await repository.grantRole(id, 'teacher');
    }
    const window = (raw: Record<string, string>) => usersList.window(usersList.schema.parse(raw), caller('admin'));

    const first = await repository.findAll(window({ perPage: '2' }));
    expect(first.data.map((user) => user.name)).toEqual(['Ada', 'Bea']);
    expect(first.meta).toEqual({ page: 1, perPage: 2, total: 3, lastPage: 2 });

    const teachers = await repository.findAll(window({ 'filter[role]': 'teacher', sort: '-name' }));
    expect(teachers.data.map((user) => user.name)).toEqual(['Cleo', 'Ada']);
    expect(teachers.data[0]?.roles).toEqual(['applicant', 'teacher']);
  });

  it('filters by part of the name, in any case', async () => {
    for (const name of ['Jose Protacio Rizal Jr.', 'Ada Lovelace', '100% Rizal']) {
      await repository.create({
        ...input,
        name,
        email: `${name.length}@example.com`,
      });
    }
    const filter = (value: string) =>
      repository.findAll(usersList.window(usersList.schema.parse({ 'filter[name]': value }), caller('admin')));

    const rizals = await filter('rIZAL');
    expect(rizals.data.map((user) => user.name)).toEqual(['100% Rizal', 'Jose Protacio Rizal Jr.']);

    // A LIKE wildcard is matched as itself.
    const percent = await filter('%');
    expect(percent.data.map((user) => user.name)).toEqual(['100% Rizal']);
  });

  it('keeps the last admin', async () => {
    const { id } = await repository.create(input);
    await repository.grantRole(id, 'admin');

    await expect(repository.revokeRole(id, 'admin')).rejects.toThrow(ConflictException);
    await expect(repository.revokeRole(id, 'admin')).rejects.toMatchObject({
      rule: 'last-admin',
    });
    await expect(repository.findById(id)).resolves.toMatchObject({
      roles: ['admin', 'applicant'],
    });
  });

  it('lets one of two admins go', async () => {
    const first = await repository.create(input);
    const second = await repository.create({
      ...input,
      email: 'grace@example.com',
    });
    await repository.grantRole(first.id, 'admin');
    await repository.grantRole(second.id, 'admin');

    await repository.revokeRole(first.id, 'admin');

    await expect(repository.revokeRole(second.id, 'admin')).rejects.toThrow(ConflictException);
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs a sign-up with no causer, and never the password', async () => {
      const created = await repository.create(input);

      expect(await entries()).toEqual([
        expect.objectContaining({
          event: 'created',
          subjectType: 'user',
          subjectId: created.id,
          causerId: null,
          changes: {
            attributes: {
              id: created.id,
              name: 'Ada',
              email: 'ada@example.com',
              emailVerifiedAt: null,
              deactivatedAt: null,
              roles: ['applicant'],
            },
          },
        }),
      ]);
    });

    it('logs only the changed columns, with the causer', async () => {
      const created = await repository.create(input);
      const causerId = await seedUser(testDatabase.database);

      await asUser(causerId, () =>
        repository.update({
          id: created.id,
          name: 'Ada L.',
          email: input.email,
        }),
      );

      expect((await entries())[1]).toMatchObject({
        event: 'updated',
        causerId,
        changes: { old: { name: 'Ada' }, attributes: { name: 'Ada L.' } },
      });
    });

    it('logs nothing for an update that changes nothing, or fails', async () => {
      const created = await repository.create(input);
      await repository.create({ ...input, email: 'other@example.com' });

      await repository.update({ id: created.id, name: 'Ada' });
      await repository.update({ id: created.id });
      await expect(repository.update({ id: created.id, email: 'other@example.com' })).rejects.toThrow(
        ConflictException,
      );

      expect((await entries()).map((entry) => entry.event)).toEqual(['created', 'created']);
    });

    it('logs nothing for a password change', async () => {
      const created = await repository.create(input);

      await repository.updatePasswordHash(created.id, 'new-hash');

      expect(await entries()).toHaveLength(1);
    });

    it('logs a verified email address', async () => {
      const created = await repository.create(input);

      await repository.markEmailVerified(created.id, 'old@example.com');
      await repository.markEmailVerified(created.id, input.email);

      expect((await entries())[1]).toMatchObject({
        event: 'updated',
        description: 'Verified email address',
        changes: {
          old: { emailVerifiedAt: null },
          attributes: { emailVerifiedAt: expect.any(String) as unknown },
        },
      });
      expect(await entries()).toHaveLength(2);
    });

    it('logs role changes, but not a grant that changes nothing', async () => {
      const created = await repository.create(input);

      await repository.grantRole(created.id, 'registrar');
      await repository.grantRole(created.id, 'registrar');
      await repository.revokeRole(created.id, 'applicant');
      await repository.revokeRole(created.id, 'applicant');

      expect((await entries()).slice(1)).toEqual([
        expect.objectContaining({
          event: 'roles-assigned',
          changes: {
            old: { roles: ['applicant'] },
            attributes: { roles: ['applicant', 'registrar'] },
          },
        }),
        expect.objectContaining({
          event: 'roles-assigned',
          changes: {
            old: { roles: ['applicant', 'registrar'] },
            attributes: { roles: ['registrar'] },
          },
        }),
      ]);
    });

    it('logs a deactivation and an activation once each, with the causer', async () => {
      const { id } = await repository.create(input);
      const admin = await repository.create({
        ...input,
        email: 'admin@example.com',
      });

      await asUser(admin.id, async () => {
        await repository.deactivate(id);
        await repository.deactivate(id);
        await repository.activate(id);
        await repository.activate(id);
      });

      const logged = (await entries()).filter((entry) => entry.subjectId === id);
      expect(logged.map((entry) => entry.event)).toEqual(['created', 'deactivated', 'activated']);
      expect(logged[1]).toMatchObject({
        causerId: admin.id,
        changes: {
          old: { deactivatedAt: null },
          attributes: { deactivatedAt: expect.any(String) as unknown },
        },
      });
      expect(JSON.stringify(logged)).not.toContain('hashed');
    });
  });
});
