import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../tests/helpers/list.js';
import { seedApplication, seedUser } from '../../tests/helpers/seed.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { userRoles } from '../database/schemas/users/user-roles.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { applicantsList } from './applicants.list.js';
import { ApplicantsRepository } from './applicants.repository.js';

describe('ApplicantsRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: ApplicantsRepository;

  const fields = {
    firstName: 'Maria',
    middleName: 'Santos',
    lastName: 'Dela Cruz',
    suffix: null,
    gender: 'female' as const,
    birthDate: '2008-03-14',
    civilStatus: 'single' as const,
    email: ' Maria@Example.com ',
    contactNumber: '09123456789',
  };
  const missingId = '00000000-0000-4000-8000-000000000000';
  const open = { requireOpen: true };
  const any = { requireOpen: false };
  let input: typeof fields & { userId: string };

  const list = (query: Record<string, string>, ownerId?: string) =>
    repository.findAll(applicantsList.window(applicantsList.schema.parse(query), caller('admin')), ownerId);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new ApplicantsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    input = { ...fields, userId: await seedUser(testDatabase.database) };
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates and lists applicants as domain objects', async () => {
    const created = await repository.create(input);

    expect(created).toEqual({
      ...input,
      id: expect.any(String) as unknown,
      email: 'maria@example.com',
      createdAt: expect.any(String) as unknown,
      deletedAt: null,
    });
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([created]);
    await expect(repository.findById(created.id)).resolves.toEqual({
      record: created,
      access: { ownerId: input.userId, open: true },
    });
  });

  it('filters by email and includes the account with its roles', async () => {
    const mine = await repository.create(input);
    await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: 'other@example.com',
    });
    await testDatabase.database.insert(userRoles).values({ userId: input.userId, role: 'applicant' });
    const query = applicantsList.schema.parse({
      'filter[email]': 'MARIA@',
      include: 'user',
    });

    const page = await repository.findAll(applicantsList.window(query, caller('admin')));

    expect(page.meta.total).toBe(1);
    expect(page.data).toEqual([
      {
        ...mine,
        user: expect.objectContaining({
          id: input.userId,
          roles: ['applicant'],
        }) as unknown,
      },
    ]);
    expect(() => applicantsList.window(query, caller('registrar'))).toThrow(UnprocessableEntityException);
  });

  it('answers a duplicate email with a conflict', async () => {
    await repository.create(input);
    const other = {
      ...input,
      userId: await seedUser(testDatabase.database),
    };

    await expect(repository.create(other)).rejects.toThrow(
      'An applicant with this email already exists, possibly deleted. Restore that record instead.',
    );
  });

  it("allows one profile per user, and says that's the clash", async () => {
    await repository.create(input);

    await expect(repository.create({ ...input, email: 'second@example.com' })).rejects.toThrow(
      'Your applicant profile already exists, possibly deleted.',
    );
  });

  it('answers an update to a duplicate email with a conflict', async () => {
    await repository.create(input);
    const { id } = await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: 'ana@example.com',
    });

    await expect(repository.update({ id, email: input.email }, any)).rejects.toThrow(ConflictException);
  });

  it('rejects a value outside an enum', async () => {
    await expect(repository.create({ ...input, gender: 'unknown' as 'female' })).rejects.toMatchObject({
      // invalid_text_representation: the value isn't a label of the `gender` type.
      cause: { code: '22P02' },
    });
  });

  it('returns null when the applicant does not exist', async () => {
    await expect(repository.findById(missingId)).resolves.toBeNull();
    await expect(repository.update({ id: missingId, firstName: 'Ana' }, any)).resolves.toBeNull();
  });

  it('leaves omitted fields untouched on update', async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id, firstName: 'Ana' }, any)).resolves.toEqual({
      ...created,
      firstName: 'Ana',
    });
  });

  it('normalizes the email when updating', async () => {
    const { id } = await repository.create(input);

    await expect(repository.update({ id, email: ' Ana@Example.com ' }, any)).resolves.toMatchObject({
      email: 'ana@example.com',
    });
  });

  it('returns the current applicant when there is nothing to update', async () => {
    const created = await repository.create(input);

    await expect(repository.update({ id: created.id }, any)).resolves.toEqual(created);
  });

  it('hides a soft-deleted applicant until it is restored', async () => {
    const created = await repository.create(input);

    await expect(repository.delete(created.id)).resolves.toBe(true);
    await expect(repository.delete(created.id)).resolves.toBe(false);
    await expect(repository.findById(created.id)).resolves.toBeNull();
    await expect(repository.update({ id: created.id, firstName: 'Ana' }, any)).resolves.toBeNull();
    await expect(rows(list({}))).resolves.toEqual([]);
    await expect(rows(list({}, input.userId))).resolves.toEqual([]);
    for (const trashed of ['with', 'only']) {
      await expect(rows(list({ 'filter[trashed]': trashed }))).resolves.toEqual([
        { ...created, deletedAt: expect.any(String) as unknown },
      ]);
    }

    await expect(repository.restore(created.id)).resolves.toEqual(created);
    await expect(repository.findById(created.id)).resolves.not.toBeNull();
    await expect(repository.restore(missingId)).resolves.toBeNull();
  });

  it("keeps a soft-deleted applicant's email and account taken", async () => {
    const { id } = await repository.create(input);
    await repository.delete(id);
    const otherUser = await seedUser(testDatabase.database);

    await expect(repository.create({ ...input, userId: otherUser })).rejects.toThrow(
      'An applicant with this email already exists, possibly deleted.',
    );
    await expect(repository.create({ ...input, email: 'second@example.com' })).rejects.toThrow(
      'Your applicant profile already exists, possibly deleted.',
    );
  });

  it('force deletes only a soft-deleted applicant', async () => {
    const { id } = await repository.create(input);

    await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toBe(true);
    await expect(repository.forceDelete(id)).resolves.toBe(false);
    await expect(rows(list({ 'filter[trashed]': 'with' }))).resolves.toEqual([]);
  });

  it('only lets those who may restore see deleted applicants', () => {
    const query = applicantsList.schema.parse({ 'filter[trashed]': 'only' });

    expect(() => applicantsList.window(query, caller('registrar'))).toThrow(UnprocessableEntityException);
  });

  describe('list filters', () => {
    let maria: string;
    let juan: string;

    beforeEach(async () => {
      maria = (await repository.create({ ...input, suffix: 'III' })).id;
      juan = (
        await repository.create({
          ...input,
          userId: await seedUser(testDatabase.database),
          firstName: 'Juan',
          middleName: null,
          lastName: 'Abad',
          gender: 'male',
          email: 'juan_100%@example.com',
        })
      ).id;
    });

    const ids = async (query: Record<string, string>) => (await rows(list(query))).map((row) => row.id);

    it('sorts by last name unless asked otherwise', async () => {
      await expect(ids({})).resolves.toEqual([juan, maria]);
      await expect(ids({ sort: '-lastName' })).resolves.toEqual([maria, juan]);
      await expect(ids({ sort: 'firstName' })).resolves.toEqual([juan, maria]);
    });

    it('filters by id, partial names and gender', async () => {
      await expect(ids({ 'filter[id]': maria })).resolves.toEqual([maria]);
      await expect(ids({ 'filter[firstName]': 'ARI' })).resolves.toEqual([maria]);
      await expect(ids({ 'filter[lastName]': 'aba' })).resolves.toEqual([juan]);
      await expect(ids({ 'filter[gender]': 'male' })).resolves.toEqual([juan]);
    });

    it.each(['maria', 'SANTOS', 'cruz', 'iii', 'maria@example'])('searches for "%s"', async (search) => {
      await expect(ids({ 'filter[search]': search })).resolves.toEqual([maria]);
    });

    it('needs every word, in any column', async () => {
      await expect(ids({ 'filter[search]': ' cruz   maria ' })).resolves.toEqual([maria]);
      await expect(ids({ 'filter[search]': 'maria abad' })).resolves.toEqual([]);
    });

    it('matches % and _ literally', async () => {
      await expect(ids({ 'filter[search]': '%' })).resolves.toEqual([juan]);
      await expect(ids({ 'filter[search]': 'n_1' })).resolves.toEqual([juan]);
      await expect(ids({ 'filter[search]': 'm_ria' })).resolves.toEqual([]);
    });

    it('uses only the first five words, and ignores a blank search', async () => {
      await expect(ids({ 'filter[search]': 'a a a a a nowhere' })).resolves.toEqual([juan, maria]);
      await expect(ids({ 'filter[search]': '   ' })).resolves.toEqual([juan, maria]);
    });

    it('refuses a search over 100 characters', () => {
      expect(applicantsList.schema.safeParse({ 'filter[search]': 'a'.repeat(101) }).success).toBe(false);
      expect(applicantsList.schema.safeParse({ 'filter[search]': 'a'.repeat(100) }).success).toBe(true);
    });

    it("keeps a search inside the owner's scope", async () => {
      await expect(rows(list({ 'filter[search]': 'juan' }, input.userId))).resolves.toEqual([]);
    });
  });

  it("lists only one owner's profile when asked to", async () => {
    const mine = await repository.create(input);
    await repository.create({
      ...input,
      userId: await seedUser(testDatabase.database),
      email: 'ana@example.com',
    });

    await expect(rows(repository.findAll(everything()))).resolves.toHaveLength(2);
    await expect(rows(repository.findAll(everything(), input.userId))).resolves.toEqual([mine]);
  });

  it('locks the profile once an application leaves draft', async () => {
    const { id } = await repository.create(input);
    await seedApplication(testDatabase.database, id);
    await expect(repository.update({ id, firstName: 'Ana' }, open)).resolves.toMatchObject({ firstName: 'Ana' });

    await seedApplication(testDatabase.database, id, {
      status: 'submitted',
      intakeSchoolYear: 2028,
    });

    await expect(repository.findById(id)).resolves.toMatchObject({
      access: { open: false },
    });
    await expect(repository.update({ id, firstName: 'Eva' }, open)).rejects.toThrow('The profile is locked');
    await expect(repository.update({ id, firstName: 'Eva' }, any)).resolves.toMatchObject({ firstName: 'Eva' });
  });

  it('soft deletes a profile with applications, but never force deletes it', async () => {
    const { id } = await repository.create(input);
    await seedApplication(testDatabase.database, id);

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.forceDelete(id)).rejects.toThrow(
      'The applicant still has applications and cannot be deleted.',
    );
    await expect(repository.restore(id)).resolves.not.toBeNull();
  });

  describe('audit log', () => {
    const entries = () => auditEntries(testDatabase.database);

    it('logs every lifecycle write with the causer', async () => {
      const created = await asUser(input.userId, () => repository.create(input));
      await asUser(input.userId, () => repository.update({ id: created.id, firstName: 'Ana' }, open));
      await repository.update({ id: created.id, firstName: 'Ana' }, open);
      await repository.delete(created.id);
      await repository.restore(created.id);
      // Restoring a live profile logs nothing.
      await repository.restore(created.id);
      await repository.delete(created.id);
      await repository.forceDelete(created.id);

      expect(await entries()).toEqual([
        expect.objectContaining({
          event: 'created',
          subjectType: 'applicant',
          subjectId: created.id,
          causerId: input.userId,
          changes: {
            attributes: expect.objectContaining({
              firstName: 'Maria',
            }) as unknown,
          },
        }),
        expect.objectContaining({
          event: 'updated',
          causerId: input.userId,
          changes: {
            old: { firstName: 'Maria' },
            attributes: { firstName: 'Ana' },
          },
        }),
        expect.objectContaining({
          event: 'deleted',
          causerId: null,
        }),
        expect.objectContaining({ event: 'restored' }),
        expect.objectContaining({ event: 'deleted' }),
        expect.objectContaining({
          event: 'force-deleted',
          changes: {
            old: expect.objectContaining({ firstName: 'Ana' }) as unknown,
          },
        }),
      ]);
    });

    it('logs nothing when the write is refused', async () => {
      const created = await repository.create(input);
      await seedApplication(testDatabase.database, created.id, {
        status: 'submitted',
      });

      await expect(repository.update({ id: created.id, firstName: 'Ana' }, open)).rejects.toThrow(RuleViolation);
      await expect(repository.forceDelete(created.id)).rejects.toThrow(RuleViolation);

      expect((await entries()).map((entry) => entry.event)).toEqual(['created']);
    });
  });
});
