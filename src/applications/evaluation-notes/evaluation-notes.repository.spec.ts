import { NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { caller, everything, rows } from '../../../tests/helpers/list.js';
import { seedApplicant, seedApplication, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { applications } from '../../database/schemas/applications/application.js';
import { evaluationNotes } from '../../database/schemas/applications/evaluation-note.js';
import { users } from '../../database/schemas/users/user.js';
import { evaluationNotesList } from './evaluation-notes.list.js';
import { EvaluationNotesRepository } from './evaluation-notes.repository.js';

describe('EvaluationNotesRepository', () => {
  const { audit, asUser } = auditing();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let repository: EvaluationNotesRepository;

  const missingId = '00000000-0000-4000-8000-000000000000';
  let registrarId: string;
  let applicantId: string;
  let applicationId: string;
  let clock: number;

  /** Adds a note, then spaces `createdAt` a minute apart so the order doesn't depend on timing. */
  const add = async (body: string, onApplication = applicationId) => {
    const created = await repository.create({ applicationId: onApplication, authorId: registrarId, body });
    const createdAt = new Date(Date.UTC(2026, 11, 2, 8, clock++));
    await testDatabase.database.update(evaluationNotes).set({ createdAt }).where(eq(evaluationNotes.id, created.id));
    return { ...created, createdAt: createdAt.toISOString() };
  };

  const list = (raw: Record<string, string> = {}) =>
    rows(
      repository.findAll(
        applicationId,
        evaluationNotesList.window(evaluationNotesList.schema.parse(raw), caller('registrar')),
      ),
    );

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    repository = new EvaluationNotesRepository(testDatabase.database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    clock = 0;
    registrarId = await seedUser(testDatabase.database);
    await testDatabase.database.update(users).set({ name: 'Rosa Registrar' }).where(eq(users.id, registrarId));
    applicantId = await seedApplicant(testDatabase.database);
    applicationId = await seedApplication(testDatabase.database, applicantId, { status: 'under-review' });
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("saves a note with its author's id and name", async () => {
    const created = await repository.create({ applicationId, authorId: registrarId, body: 'Strong grades.' });

    expect(created).toEqual({
      id: expect.any(String) as unknown,
      applicationId,
      authorId: registrarId,
      authorName: 'Rosa Registrar',
      body: 'Strong grades.',
      createdAt: expect.any(String) as unknown,
    });
    await expect(list()).resolves.toEqual([created]);
  });

  it('accepts a note on a decided application', async () => {
    await testDatabase.database
      .update(applications)
      .set({ status: 'admitted' })
      .where(eq(applications.id, applicationId));

    await expect(add('Admitted on appeal.')).resolves.toMatchObject({ body: 'Admitted on appeal.' });
  });

  it('refuses a missing or soft-deleted application', async () => {
    await expect(repository.create({ applicationId: missingId, authorId: registrarId, body: 'x' })).rejects.toThrow(
      NotFoundException,
    );

    await testDatabase.database.update(applications).set({ deletedAt: new Date() });
    await expect(repository.applicationExists(applicationId)).resolves.toBe(false);
    await expect(add('x')).rejects.toThrow(NotFoundException);
  });

  it('lists newest first by default, and only the application’s own notes', async () => {
    const first = await add('First');
    const second = await add('Second');
    const otherId = await seedApplication(testDatabase.database, applicantId, { intakeSchoolYear: 2028 });
    await add('Elsewhere', otherId);

    await expect(list()).resolves.toEqual([second, first]);
    await expect(list({ sort: 'createdAt' })).resolves.toEqual([first, second]);
    await expect(rows(repository.findAll(otherId, everything()))).resolves.toHaveLength(1);
    await expect(repository.applicationExists(applicationId)).resolves.toBe(true);
  });

  it('logs the note under itself, naming its application and author', async () => {
    const created = await asUser(registrarId, () =>
      repository.create({ applicationId, authorId: registrarId, body: 'Interviewed.' }),
    );

    const logged = await auditEntries(testDatabase.database);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      subjectType: 'evaluation-note',
      subjectId: created.id,
      event: 'created',
      causerId: registrarId,
      properties: { applicationId },
    });
  });

  it('logs nothing for a refused note', async () => {
    await expect(repository.create({ applicationId: missingId, authorId: registrarId, body: 'x' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(auditEntries(testDatabase.database)).resolves.toEqual([]);
  });
});
