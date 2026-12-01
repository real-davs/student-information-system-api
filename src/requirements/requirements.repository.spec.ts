import { ConflictException } from '@nestjs/common';
import { auditEntries, auditing } from '../../tests/helpers/audit.js';
import { caller, rows } from '../../tests/helpers/list.js';
import { createTestDatabase } from '../../tests/helpers/test-database.js';
import { RuleViolation } from '../lib/rule-violation.js';
import { requirementsList } from './requirements.list.js';
import { type CreateRequirementInput, RequirementsRepository } from './requirements.repository.js';
import { seedRequirements } from './requirements.seed.js';

describe('RequirementsRepository', () => {
  const { audit } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: RequirementsRepository;

  const missingId = '00000000-0000-4000-8000-000000000000';
  const form137 = (overrides: Partial<CreateRequirementInput> = {}): CreateRequirementInput => ({
    code: 'FORM_137',
    name: 'Form 137 (permanent record)',
    ...overrides,
  });

  const window = (raw: Record<string, string>) =>
    requirementsList.window(requirementsList.schema.parse(raw), caller('registrar'));
  const codes = async (raw: Record<string, string>) =>
    (await rows(repository.findAll(window(raw)))).map((requirement) => requirement.code);
  const events = async () =>
    (await auditEntries(testDatabase.database))
      .filter((entry) => entry.subjectType === 'requirement')
      .map(({ event, description }) => [event, description]);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new RequirementsRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it('creates a requirement, required by default', async () => {
    const created = await repository.create(form137());

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      code: 'FORM_137',
      name: 'Form 137 (permanent record)',
      description: null,
      isRequired: true,
      deactivatedAt: null,
      deletedAt: null,
    });
    await expect(repository.findById(created.id)).resolves.toEqual(created);
  });

  it('updates fields, clears the description, and logs only a real change', async () => {
    const { id } = await repository.create(form137({ description: 'From the last school' }));

    await expect(repository.update({ id, name: 'Form 137' })).resolves.toMatchObject({
      name: 'Form 137',
      description: 'From the last school',
    });
    await expect(repository.update({ id, description: null, isRequired: false })).resolves.toMatchObject({
      description: null,
      isRequired: false,
    });
    await repository.update({ id });
    await expect(repository.update({ id: missingId, name: 'X' })).resolves.toBeNull();

    await expect(events()).resolves.toEqual([
      ['created', 'Created requirement'],
      ['updated', 'Updated requirement'],
      ['updated', 'Updated requirement'],
    ]);
  });

  it('refuses a duplicate code, even of a soft-deleted requirement', async () => {
    const { id } = await repository.create(form137());
    const other = await repository.create(form137({ code: 'MEDICAL', name: 'Medical record' }));
    await expect(repository.update({ id: other.id, code: 'FORM_137' })).rejects.toThrow(ConflictException);

    await repository.delete(id);
    await expect(repository.create(form137())).rejects.toThrow(ConflictException);
  });

  it('filters and sorts the list', async () => {
    await repository.create(form137());
    await repository.create({ code: 'BIRTH_CERT', name: 'PSA birth certificate' });
    const { id } = await repository.create({ code: 'ID_PHOTO', name: '2x2 ID photo', isRequired: false });
    await repository.deactivate(id);

    await expect(codes({})).resolves.toEqual(['BIRTH_CERT', 'FORM_137', 'ID_PHOTO']);
    await expect(codes({ sort: '-name' })).resolves.toEqual(['BIRTH_CERT', 'FORM_137', 'ID_PHOTO']);
    await expect(codes({ 'filter[code]': 'form_137' })).resolves.toEqual(['FORM_137']);
    await expect(codes({ 'filter[name]': 'CERT' })).resolves.toEqual(['BIRTH_CERT']);
    await expect(codes({ 'filter[isRequired]': 'false' })).resolves.toEqual(['ID_PHOTO']);
    await expect(codes({ 'filter[status]': 'active' })).resolves.toEqual(['BIRTH_CERT', 'FORM_137']);
    await expect(codes({ 'filter[status]': 'deactivated' })).resolves.toEqual(['ID_PHOTO']);

    await repository.delete(id);
    await expect(codes({})).resolves.toEqual(['BIRTH_CERT', 'FORM_137']);
    await expect(codes({ 'filter[trashed]': 'only' })).resolves.toEqual(['ID_PHOTO']);
  });

  it('runs the lifecycle: soft delete, restore, force delete, deactivate', async () => {
    const { id } = await repository.create(form137());

    await expect(repository.forceDelete(id)).rejects.toThrow(RuleViolation);
    await expect(repository.deactivate(id)).resolves.toMatchObject({
      deactivatedAt: expect.any(String) as unknown,
    });
    await repository.deactivate(id);
    await expect(repository.activate(id)).resolves.toMatchObject({ deactivatedAt: null });

    await expect(repository.delete(id)).resolves.toBe(true);
    await expect(repository.delete(id)).resolves.toBe(false);
    await expect(repository.findById(id)).resolves.toBeNull();
    await expect(repository.update({ id, name: 'X' })).resolves.toBeNull();
    await expect(repository.restore(id)).resolves.toMatchObject({ deletedAt: null });
    await repository.delete(id);
    await expect(repository.forceDelete(id)).resolves.toBe(true);

    await expect(events()).resolves.toEqual([
      ['created', 'Created requirement'],
      ['deactivated', 'Deactivated requirement'],
      ['activated', 'Activated requirement'],
      ['deleted', 'Deleted requirement'],
      ['restored', 'Restored requirement'],
      ['deleted', 'Deleted requirement'],
      ['force-deleted', 'Deleted requirement for good'],
    ]);
  });

  it('reports a missing requirement', async () => {
    await expect(repository.delete(missingId)).resolves.toBe(false);
    await expect(repository.restore(missingId)).resolves.toBeNull();
    await expect(repository.forceDelete(missingId)).resolves.toBe(false);
    await expect(repository.deactivate(missingId)).resolves.toBeNull();
    await expect(repository.activate(missingId)).resolves.toBeNull();
  });

  it('seeds the four sample requirements once', async () => {
    await expect(seedRequirements(repository)).resolves.toEqual(['FORM_137', 'BIRTH_CERT', 'MEDICAL', 'ID_PHOTO']);
    await expect(seedRequirements(repository)).resolves.toEqual([]);
    await expect(codes({ 'filter[isRequired]': 'true' })).resolves.toEqual([
      'BIRTH_CERT',
      'FORM_137',
      'ID_PHOTO',
      'MEDICAL',
    ]);
  });
});
