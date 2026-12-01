import { ConflictException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ApplicantsRepository } from '../../src/applicants/applicants.repository.js';
import { ApplicationDocumentsRepository } from '../../src/applications/application-documents/application-documents.repository.js';
import { ApplicationsRepository } from '../../src/applications/applications.repository.js';
import { CoursesRepository } from '../../src/courses/courses.repository.js';
import { userRoles } from '../../src/database/schemas/users/user-roles.js';
import { DepartmentsRepository } from '../../src/departments/departments.repository.js';
import { RuleViolation } from '../../src/lib/rule-violation.js';
import { TermsRepository } from '../../src/terms/terms.repository.js';
import { UsersRepository } from '../../src/users/users.repository.js';
import { auditEntries, auditing } from '../helpers/audit.js';
import { seedApplicant, seedApplication, seedCourse } from '../helpers/seed.js';
import { createPgDatabase, holdTransaction, isWaiting } from './pg-database.js';

/**
 * Each test holds another transaction open on a second connection, as a
 * concurrent request would, starts the code under test, and checks that it waits
 * for that transaction and then sees what it committed. Without the lock, the
 * code would read the old row, not wait, and commit a write it should refuse.
 */
describe('Row locks (PostgreSQL)', () => {
  const { audit } = auditing();
  let pg: Awaited<ReturnType<typeof createPgDatabase>>;

  beforeAll(async () => {
    pg = await createPgDatabase();
  });

  beforeEach(async () => {
    await pg.clear();
  });

  afterAll(async () => {
    await pg.close();
  });

  const submitInAnotherRequest = (applicantId: string, applicationId: string) =>
    holdTransaction(
      pg.connect,
      `select 1 from applicants where id = '${applicantId}' for update;
       select 1 from applications where id = '${applicationId}' for update;
       update applications set status = 'submitted', submitted_at = now() where id = '${applicationId}';`,
    );

  it('keeps the last admin when two admins are revoked at once', async () => {
    const users = new UsersRepository(pg.database, audit);
    const ada = await users.create({
      name: 'Ada',
      email: 'ada@example.com',
      passwordHash: 'x',
      roles: ['admin'],
    });
    const grace = await users.create({
      name: 'Grace',
      email: 'grace@example.com',
      passwordHash: 'x',
      roles: ['admin'],
    });

    // Another request is revoking Grace's admin role, as revokeRole() does.
    const other = await holdTransaction(
      pg.connect,
      `select pg_advisory_xact_lock(hashtext('user_roles.admin'));
       delete from user_roles where user_id = '${grace.id}' and role = 'admin';`,
    );
    const revoke = users.revokeRole(ada.id, 'admin');
    expect(await isWaiting(revoke)).toBe(true);

    await other.commit();
    await expect(revoke).rejects.toThrow(RuleViolation);
    await expect(
      pg.database.select().from(userRoles).where(eq(userRoles.role, 'admin')),
    ).resolves.toEqual([{ userId: ada.id, role: 'admin' }]);
  });

  describe('a submitted application', () => {
    let applicantId: string;
    let applicationId: string;

    beforeEach(async () => {
      applicantId = await seedApplicant(pg.database);
      applicationId = await seedApplication(pg.database, applicantId);
    });

    it('takes no new document once the submit commits', async () => {
      const documents = new ApplicationDocumentsRepository(pg.database, audit);

      const other = await submitInAnotherRequest(applicantId, applicationId);
      const upload = documents.create({
        applicationId,
        type: 'identification',
        remarks: null,
        originalName: 'id.pdf',
        path: 'a1b2.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        status: 'pending',
        uploadedAt: '2026-11-27T08:00:00.000Z',
      });
      expect(await isWaiting(upload)).toBe(true);

      await other.commit();
      await expect(upload).rejects.toThrow(
        expect.objectContaining({ rule: 'application-not-draft' }),
      );
    });

    it('locks the applicant profile once the submit commits', async () => {
      const applicants = new ApplicantsRepository(pg.database, audit);

      const other = await submitInAnotherRequest(applicantId, applicationId);
      const edit = applicants.update(
        { id: applicantId, firstName: 'Maria Clara' },
        { requireOpen: true },
      );
      expect(await isWaiting(edit)).toBe(true);

      await other.commit();
      await expect(edit).rejects.toThrow(expect.objectContaining({ rule: 'profile-locked' }));
    });
  });

  it('submits nothing for a course that is being deactivated', async () => {
    const applications = new ApplicationsRepository(pg.database, audit);
    const courseId = await seedCourse(pg.database);
    const applicantId = await seedApplicant(pg.database);
    const applicationId = await seedApplication(pg.database, applicantId, { courseId });

    const other = await holdTransaction(
      pg.connect,
      `select 1 from courses where id = '${courseId}' for update;
       update courses set deactivated_at = now() where id = '${courseId}';`,
    );
    const submit = applications.submit(applicationId);
    expect(await isWaiting(submit)).toBe(true);

    await other.commit();
    await expect(submit).rejects.toThrow(expect.objectContaining({ rule: 'record-deactivated' }));
  });

  it('creates no course in a department that is being deactivated', async () => {
    const departments = new DepartmentsRepository(pg.database, audit);
    const courses = new CoursesRepository(pg.database, audit);
    const { id } = await departments.create({
      code: 'DIT',
      name: 'Department of Information Technology',
    });

    const other = await holdTransaction(
      pg.connect,
      `select 1 from departments where id = '${id}' for update;
       update departments set deactivated_at = now() where id = '${id}';`,
    );
    const create = courses.create({
      departmentId: id,
      code: 'BSIT',
      name: 'Bachelor of Science in IT',
    });
    expect(await isWaiting(create)).toBe(true);

    await other.commit();
    await expect(create).rejects.toThrow(expect.objectContaining({ rule: 'record-deactivated' }));
  });

  it("logs each update's old values as the previous update left them", async () => {
    const users = new UsersRepository(pg.database, audit);
    const ada = await users.create({ name: 'Ada', email: 'ada@example.com', passwordHash: 'x' });

    const other = await holdTransaction(
      pg.connect,
      `select 1 from users where id = '${ada.id}' for update;
       update users set name = 'Ada L.' where id = '${ada.id}';`,
    );
    const update = users.update({ id: ada.id, name: 'Ada Lovelace' });
    expect(await isWaiting(update)).toBe(true);

    await other.commit();
    await update;
    const entries = await auditEntries(pg.database);
    expect(entries.at(-1)?.changes).toEqual({
      old: { name: 'Ada L.' },
      attributes: { name: 'Ada Lovelace' },
    });
  });

  it('answers one of two identical creates with a 409', async () => {
    const departments = new DepartmentsRepository(pg.database, audit);
    const input = { code: 'DIT', name: 'Department of Information Technology' };

    const results = await Promise.allSettled([
      departments.create(input),
      departments.create(input),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')?.reason).toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses to delete a department a course uses for good, with a 409', async () => {
    const departments = new DepartmentsRepository(pg.database, audit);
    const courses = new CoursesRepository(pg.database, audit);
    const { id } = await departments.create({
      code: 'DIT',
      name: 'Department of Information Technology',
    });
    await courses.create({ departmentId: id, code: 'BSIT', name: 'Bachelor of Science in IT' });
    await departments.delete(id);

    await expect(departments.forceDelete(id)).rejects.toThrow(ConflictException);
  });

  it('keeps one current term when another request sets a different one', async () => {
    const terms = new TermsRepository(pg.database, audit);
    const first = await terms.create({
      schoolYear: 2026,
      term: 'first',
      startsOn: '2026-08-10',
      endsOn: '2026-12-18',
    });
    const second = await terms.create({
      schoolYear: 2026,
      term: 'second',
      startsOn: '2027-01-11',
      endsOn: '2027-05-21',
    });

    // Another request is setting the first term as current, as setCurrent() does.
    const other = await holdTransaction(
      pg.connect,
      `select pg_advisory_xact_lock(hashtext('terms.current'));
       update terms set is_current = true where id = '${first.id}';`,
    );
    const setSecond = terms.setCurrent(second.id);
    expect(await isWaiting(setSecond)).toBe(true);

    await other.commit();
    await expect(setSecond).resolves.toMatchObject({ isCurrent: true });
    await expect(terms.findById(first.id)).resolves.toMatchObject({ isCurrent: false });
    expect(
      (await auditEntries(pg.database))
        .filter((entry) => entry.subjectType === 'term')
        .map(({ subjectId, event }) => [subjectId, event]),
    ).toContainEqual([first.id, 'current-unset']);
  });
});
