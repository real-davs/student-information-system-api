import { auditEntries, auditing } from '../../../tests/helpers/audit.js';
import { caller } from '../../../tests/helpers/list.js';
import { seedRequirement, seedStudent, seedStudentRequirement, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { requirementUploads } from '../../database/schemas/students/requirement-upload.js';
import { studentRequirements } from '../../database/schemas/students/student-requirement.js';
import { studentRequirementsList } from './student-requirements.list.js';
import { StudentRequirementsRepository } from './student-requirements.repository.js';

describe('StudentRequirementsRepository', () => {
  const { audit, asUser } = auditing();
  const missingId = '00000000-0000-4000-8000-000000000000';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let database: typeof testDatabase.database;
  let repository: StudentRequirementsRepository;
  let studentId: string;
  let staffId: string;
  let requirementId: string;
  let rowId: string;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    ({ database } = testDatabase);
    repository = new StudentRequirementsRepository(database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    ({ id: studentId } = await seedStudent(database));
    staffId = await seedUser(database);
    requirementId = await seedRequirement(database, 'FORM_137');
    rowId = await seedStudentRequirement(database, studentId, requirementId);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  const key = () => ({ studentId, studentRequirementId: rowId });

  const upload = (overrides: Partial<ReturnType<typeof key>> = {}, originalName = 'form.pdf') =>
    repository.createUpload({
      ...key(),
      originalName,
      path: `requirement-uploads/${originalName}`,
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy: staffId,
      ...overrides,
    });

  const review = (
    decision: 'approved' | 'rejected' | 'waived',
    remarks: string | null = null,
    overrides: Partial<ReturnType<typeof key>> = {},
  ) => repository.createReview({ ...key(), decision, remarks, reviewedBy: staffId, ...overrides });

  const list = async (raw: Record<string, string> = {}) =>
    (
      await repository.findAll(
        studentId,
        studentRequirementsList.window(studentRequirementsList.schema.parse(raw), caller('registrar')),
      )
    ).data;

  /** Uploads and reviews are ordered to the millisecond. */
  const tick = () => new Promise((resolve) => setTimeout(resolve, 3));

  it('gives the row the status of its latest upload or review', async () => {
    const status = async () => (await list())[0]?.status;
    expect(await status()).toBe('pending');

    await review('approved');
    expect(await status()).toBe('approved');
    await upload();
    expect(await status()).toBe('submitted');
    await review('rejected', 'Blurry');
    expect(await status()).toBe('rejected');
    await review('waived', 'Transferee');
    expect(await status()).toBe('waived');
  });

  it('lists each row with its item and its latest upload and review', async () => {
    const other = await seedRequirement(database, 'BIRTH_CERT', { deletedAt: new Date() });
    await seedStudentRequirement(database, studentId, other);
    const { id: otherStudent } = await seedStudent(database);
    await seedStudentRequirement(database, otherStudent, requirementId);

    await upload({}, 'first.pdf');
    await tick();
    const latestUpload = await upload({}, 'second.pdf');
    await review('rejected', 'Blurry');
    await tick();
    const latestReview = await review('approved');

    const [birth, form] = await list();
    expect(await list()).toHaveLength(2);
    expect(birth).toMatchObject({
      status: 'pending',
      requirement: { code: 'BIRTH_CERT', deletedAt: expect.any(String) as unknown },
      latestUpload: null,
      latestReview: null,
    });
    expect(form).toMatchObject({
      id: rowId,
      studentId,
      requirement: { id: requirementId },
      latestUpload,
      latestReview,
    });
    expect(form?.latestUpload).not.toHaveProperty('path');

    expect(await list({ 'filter[status]': 'approved' })).toMatchObject([{ id: rowId }]);
    expect(await list({ 'filter[status]': 'waived' })).toEqual([]);
    expect((await list({ sort: '-code' })).map((row) => row.requirement.code)).toEqual(['FORM_137', 'BIRTH_CERT']);
  });

  it('syncs only the active required items the student is missing', async () => {
    await review('approved');
    await seedRequirement(database, 'MEDICAL');
    await seedRequirement(database, 'ID_PHOTO');
    await seedRequirement(database, 'OPTIONAL', { isRequired: false });
    await seedRequirement(database, 'INACTIVE', { deactivatedAt: new Date() });
    await seedRequirement(database, 'DELETED', { deletedAt: new Date() });

    const added = await asUser(staffId, () => repository.sync(studentId));
    expect(added?.map((row) => [row.requirement.code, row.status])).toEqual([
      ['ID_PHOTO', 'pending'],
      ['MEDICAL', 'pending'],
    ]);
    expect((await auditEntries(database)).slice(-2)).toMatchObject(
      (added ?? []).map(({ id }) => ({
        subjectType: 'student-requirement',
        subjectId: id,
        event: 'created',
        causerId: staffId,
        properties: { studentId },
      })),
    );

    await expect(repository.sync(studentId)).resolves.toEqual([]);
    expect((await list()).find((row) => row.id === rowId)?.status).toBe('approved');
    await expect(repository.sync(missingId)).resolves.toBeNull();
  });

  it("treats another student's row as missing", async () => {
    const created = await upload();
    const { id: other } = await seedStudent(database);

    await expect(upload({ studentId: other })).resolves.toBeNull();
    await expect(review('approved', null, { studentId: other })).resolves.toBeNull();
    await expect(review('approved', null, { studentRequirementId: missingId })).resolves.toBeNull();

    const id = created?.id ?? '';
    await expect(repository.findUploadFile(key(), id)).resolves.toEqual({
      key: 'requirement-uploads/form.pdf',
      originalName: 'form.pdf',
    });
    await expect(repository.findUploadFile({ ...key(), studentId: other }, id)).resolves.toBeNull();
    await expect(repository.findUploadFile({ ...key(), studentRequirementId: missingId }, id)).resolves.toBeNull();
    await expect(repository.findUploadFile(key(), missingId)).resolves.toBeNull();
  });

  it('audits the upload or review, and the status only when it changes', async () => {
    await asUser(staffId, () => upload());
    await asUser(staffId, () => upload());
    await asUser(staffId, () => review('approved'));

    const logged = await auditEntries(database);
    expect(logged.map(({ subjectType, event }) => [subjectType, event])).toEqual([
      ['requirement-upload', 'created'],
      ['student-requirement', 'updated'],
      ['requirement-upload', 'created'],
      ['requirement-review', 'created'],
      ['student-requirement', 'updated'],
    ]);
    expect(logged[0]?.changes.attributes).not.toHaveProperty('path');
    expect(logged.at(-1)).toMatchObject({
      causerId: staffId,
      changes: { old: { status: 'submitted' }, attributes: { status: 'approved' } },
      properties: { studentId },
    });
  });

  it('rolls everything back when the last step fails', async () => {
    vi.spyOn(audit, 'record').mockRejectedValue(new Error('Failed.'));
    await expect(upload()).rejects.toThrow('Failed.');

    await expect(database.select().from(requirementUploads)).resolves.toEqual([]);
    await expect(database.select().from(studentRequirements)).resolves.toMatchObject([{ status: 'pending' }]);
  });

  it('knows whether a student exists', async () => {
    await expect(repository.studentExists(studentId)).resolves.toBe(true);
    await expect(repository.studentExists(missingId)).resolves.toBe(false);
  });
});
