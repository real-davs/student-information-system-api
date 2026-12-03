import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { everything, rows } from '../../../tests/helpers/list.js';
import { seedStudent, seedTerm, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { LoadOverridesRepository } from './load-overrides.repository.js';

describe('LoadOverridesRepository', () => {
  const { audit } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: LoadOverridesRepository;
  let input: Parameters<LoadOverridesRepository['create']>[0];

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new LoadOverridesRepository(
      testDatabase.database,
      audit,
      new ConfigService({ app: { privacyNoticeVersion: '2026-1' } }),
    );
  });

  beforeEach(async () => {
    await testDatabase.clear();
    input = {
      studentId: (await seedStudent(testDatabase.database)).id,
      termId: await seedTerm(testDatabase.database),
      unitLimit: 21,
      reason: 'Graduating.',
      approvedBy: await seedUser(testDatabase.database),
    };
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates one per student and term', async () => {
    const created = await repository.create(input);

    expect(created).toEqual({ ...input, id: created.id });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
    await expect(rows(repository.findAll(everything()))).resolves.toEqual([created]);
    await expect(repository.create(input)).rejects.toThrow(ConflictException);
  });

  it('refuses a missing student or term', async () => {
    for (const missing of [{ studentId: missingId }, { termId: missingId }]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(repository.create({ ...input, ...missing })).rejects.toThrow(UnprocessableEntityException);
    }
  });

  it('updates the limit, its reason and who approved it, and logs the change', async () => {
    const { id } = await repository.create(input);
    const approvedBy = await seedUser(testDatabase.database);

    await expect(repository.update({ id, unitLimit: 18, reason: 'Corrected.', approvedBy })).resolves.toEqual({
      ...input,
      id,
      unitLimit: 18,
      reason: 'Corrected.',
      approvedBy,
    });
    const entries = await auditEntries(testDatabase.database);
    expect(entries.map(({ event, subjectType }) => [event, subjectType])).toEqual([
      ['created', 'load-override'],
      ['updated', 'load-override'],
    ]);
    expect(entries[1]?.changes).toMatchObject({
      old: { unitLimit: 21, reason: 'Graduating.' },
      attributes: { unitLimit: 18, reason: 'Corrected.' },
    });
    await expect(repository.update({ id: missingId, unitLimit: 1, reason: 'None.', approvedBy })).resolves.toBeNull();
  });

  it('never holds more than 24 units', async () => {
    await expect(repository.create({ ...input, unitLimit: 25 })).rejects.toMatchObject({
      cause: { constraint: 'load_overrides_unit_limit_check' },
    });
  });
});
