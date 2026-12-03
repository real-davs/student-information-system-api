import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { auditing } from '../../../tests/helpers/audit.js';
import { seedRequirement, seedStudent, seedStudentRequirement, seedUser } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { students } from '../../database/schemas/students/student.js';
import { StudentRequirementsRepository } from '../student-requirements/student-requirements.repository.js';
import { EnrollmentStatusRepository } from './enrollment-status.repository.js';

describe('EnrollmentStatusRepository', () => {
  const { audit } = auditing();
  const version = '2026-1';
  const missingId = '00000000-0000-4000-8000-000000000000';
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let database: typeof testDatabase.database;
  let repository: EnrollmentStatusRepository;
  let studentRequirements: StudentRequirementsRepository;
  let studentId: string;
  let staffId: string;

  const withNotice = (privacyNoticeVersion: string) =>
    new EnrollmentStatusRepository(database, new ConfigService({ app: { privacyNoticeVersion } }));

  const consentTo = (consentVersion: string | null) =>
    database
      .update(students)
      .set({ consentVersion, consentGivenAt: consentVersion === null ? null : new Date() })
      .where(eq(students.id, studentId));

  const status = () => repository.findByStudentId(studentId);

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    ({ database } = testDatabase);
    repository = withNotice(version);
    studentRequirements = new StudentRequirementsRepository(database, audit);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    ({ id: studentId } = await seedStudent(database));
    staffId = await seedUser(database);
    await consentTo(version);
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it.each(['approved', 'waived'] as const)('clears a student whose item is %s', async (itemStatus) => {
    const item = await seedRequirement(database, 'FORM_137');
    await seedStudentRequirement(database, studentId, item, itemStatus);

    await expect(status()).resolves.toEqual({
      cleared: true,
      missing: [],
      requirements: [],
      consent: { requiredVersion: version, givenVersion: version },
    });
  });

  it.each(['pending', 'submitted', 'rejected'] as const)('is not cleared while an item is %s', async (itemStatus) => {
    const item = await seedRequirement(database, 'FORM_137');
    await seedStudentRequirement(database, studentId, item, itemStatus);

    await expect(status()).resolves.toMatchObject({
      cleared: false,
      missing: ['requirement:FORM_137'],
      requirements: [{ code: 'FORM_137', name: 'Name of FORM_137', status: itemStatus }],
    });
  });

  it('counts an item added later as missing until it is synced and approved', async () => {
    await seedRequirement(database, 'MEDICAL');
    await expect(status()).resolves.toMatchObject({
      cleared: false,
      missing: ['requirement:MEDICAL'],
      requirements: [{ code: 'MEDICAL', status: 'not-assigned' }],
    });

    const added = await studentRequirements.sync(studentId);
    await expect(status()).resolves.toMatchObject({
      cleared: false,
      requirements: [{ code: 'MEDICAL', status: 'pending' }],
    });

    await studentRequirements.createReview({
      studentId,
      studentRequirementId: added?.[0]?.id ?? '',
      decision: 'approved',
      remarks: null,
      reviewedBy: staffId,
    });
    await expect(status()).resolves.toMatchObject({ cleared: true, missing: [] });
  });

  it('ignores optional, deactivated and deleted items, with or without a row', async () => {
    const optional = await seedRequirement(database, 'OPTIONAL', { isRequired: false });
    const inactive = await seedRequirement(database, 'INACTIVE', { deactivatedAt: new Date() });
    await seedRequirement(database, 'DELETED', { deletedAt: new Date() });
    await seedStudentRequirement(database, studentId, optional);
    await seedStudentRequirement(database, studentId, inactive, 'rejected');

    await expect(status()).resolves.toMatchObject({ cleared: true, missing: [], requirements: [] });
  });

  it("ignores another student's approval", async () => {
    const item = await seedRequirement(database, 'FORM_137');
    const { id: other } = await seedStudent(database);
    await seedStudentRequirement(database, other, item, 'approved');

    await expect(status()).resolves.toMatchObject({
      cleared: false,
      requirements: [{ code: 'FORM_137', status: 'not-assigned' }],
    });
  });

  it('needs consent to the current notice version', async () => {
    await expect(withNotice('2027-1').findByStudentId(studentId)).resolves.toEqual({
      cleared: false,
      missing: ['consent'],
      requirements: [],
      consent: { requiredVersion: '2027-1', givenVersion: version },
    });

    await consentTo(null);
    await expect(status()).resolves.toMatchObject({
      cleared: false,
      missing: ['consent'],
      consent: { requiredVersion: version, givenVersion: null },
    });
  });

  it('lists the missing items by code, then consent', async () => {
    await consentTo(null);
    await seedRequirement(database, 'MEDICAL');
    const approved = await seedRequirement(database, 'FORM_137');
    await seedRequirement(database, 'BIRTH_CERT');
    await seedStudentRequirement(database, studentId, approved, 'approved');

    const found = await status();
    expect(found?.missing).toEqual(['requirement:BIRTH_CERT', 'requirement:MEDICAL', 'consent']);
    expect(found?.requirements.map(({ code }) => code)).toEqual(['BIRTH_CERT', 'MEDICAL']);
  });

  it('is null for a missing student', async () => {
    await expect(repository.findByStudentId(missingId)).resolves.toBeNull();
  });
});
