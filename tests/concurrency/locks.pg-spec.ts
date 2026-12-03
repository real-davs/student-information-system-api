import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { ApplicantsRepository } from '../../src/applicants/applicants.repository.js';
import { ApplicationDocumentsRepository } from '../../src/applications/application-documents/application-documents.repository.js';
import { ApplicationsRepository } from '../../src/applications/applications.repository.js';
import { DecisionsRepository } from '../../src/applications/decisions/decisions.repository.js';
import gradesConfig from '../../src/config/grades.js';
import { CoursesRepository } from '../../src/courses/courses.repository.js';
import { applicationDocuments } from '../../src/database/schemas/applications/application-document.js';
import { sections as sectionsTable } from '../../src/database/schemas/sections/section.js';
import { studentRequirements } from '../../src/database/schemas/students/student-requirement.js';
import { students } from '../../src/database/schemas/students/student.js';
import { userRoles } from '../../src/database/schemas/users/user-roles.js';
import { DepartmentsRepository } from '../../src/departments/departments.repository.js';
import { EnrollmentsRepository } from '../../src/enrollments/enrollments.repository.js';
import { RuleViolation } from '../../src/lib/rule-violation.js';
import { ClassAnnouncementsRepository } from '../../src/sections/announcements/class-announcements.repository.js';
import { SectionAttendanceRepository } from '../../src/sections/attendance/section-attendance.repository.js';
import { SectionGradesRepository } from '../../src/sections/grades/section-grades.repository.js';
import { SectionsRepository } from '../../src/sections/sections.repository.js';
import { nextStudentNumber } from '../../src/students/student-number.js';
import { StudentRequirementsRepository } from '../../src/students/student-requirements/student-requirements.repository.js';
import { TermsRepository } from '../../src/terms/terms.repository.js';
import { UsersRepository } from '../../src/users/users.repository.js';
import { auditEntries, auditing } from '../helpers/audit.js';
import {
  seedApplicant,
  seedApplication,
  seedCourse,
  seedCurriculum,
  seedCurriculumSubject,
  seedDocuments,
  seedEnrollment,
  seedRequirement,
  seedSection,
  seedStudent,
  seedStudentCurriculum,
  seedStudentRequirement,
  seedTeacher,
  seedTerm,
  seedUser,
} from '../helpers/seed.js';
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

  it('makes concurrent admissions wait for the student number counter', async () => {
    await pg.database.transaction((tx) => nextStudentNumber(tx, 2027));

    // Another admission holds the counter row, as nextStudentNumber() does.
    const other = await holdTransaction(
      pg.connect,
      `select 1 from student_number_counters where school_year = 2027 for update;
       update student_number_counters set last_number = last_number + 1 where school_year = 2027;`,
    );
    const next = pg.database.transaction((tx) => nextStudentNumber(tx, 2027));
    expect(await isWaiting(next)).toBe(true);

    await other.commit();
    await expect(next).resolves.toBe('2027-00003');
  });

  it("makes a new school year's first admissions wait for each other", async () => {
    const other = await holdTransaction(
      pg.connect,
      `insert into student_number_counters (school_year, last_number) values (2030, 1);`,
    );
    const next = pg.database.transaction((tx) => nextStudentNumber(tx, 2030));
    expect(await isWaiting(next)).toBe(true);

    await other.commit();
    await expect(next).resolves.toBe('2030-00002');
  });

  it("creates one student when two of an applicant's applications are admitted at once", async () => {
    const decisions = new DecisionsRepository(pg.database, audit);
    const decidedBy = await seedUser(pg.database);
    const applicantId = await seedApplicant(pg.database);
    const courseId = await seedCourse(pg.database);
    const ids: string[] = [];
    for (const intakeSchoolYear of [2027, 2028]) {
      await seedCurriculum(pg.database, courseId, { intakeSchoolYear });
      ids.push(
        await seedApplication(pg.database, applicantId, {
          courseId,
          intakeSchoolYear,
          status: 'submitted',
        }),
      );
    }
    for (const id of ids) await seedDocuments(pg.database, id);

    // Both wait behind this, so they really overlap.
    const other = await holdTransaction(
      pg.connect,
      `select 1 from applicants where id = '${applicantId}' for update;`,
    );
    const admitting = Promise.allSettled(
      ids.map((applicationId) =>
        decisions.create({ applicationId, decision: 'admitted', reason: null, decidedBy }),
      ),
    );
    expect(await isWaiting(admitting)).toBe(true);

    await other.commit();
    const results = await admitting;
    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
      rule: 'already-admitted',
    });
    await expect(pg.database.select().from(students)).resolves.toHaveLength(1);
  });

  describe('a submitted application', () => {
    let ownerId: string;
    let applicantId: string;
    let applicationId: string;

    beforeEach(async () => {
      ownerId = await seedUser(pg.database);
      applicantId = await seedApplicant(pg.database, ownerId);
      applicationId = await seedApplication(pg.database, applicantId);
    });

    const document = () => ({
      applicationId,
      type: 'identification' as const,
      originalName: 'id.pdf',
      path: 'a1b2.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy: ownerId,
    });

    it('takes no new document once the submit commits', async () => {
      const documents = new ApplicationDocumentsRepository(pg.database, audit);

      const other = await submitInAnotherRequest(applicantId, applicationId);
      // Not a required type, which may still be added after a submit.
      const upload = documents.create({ ...document(), type: 'other' }, { replacementOnly: true });
      expect(await isWaiting(upload)).toBe(true);

      await other.commit();
      await expect(upload).rejects.toThrow(
        expect.objectContaining({ rule: 'replacement-not-allowed' }),
      );
    });

    it('makes an admission wait for an upload, then refuses it', async () => {
      const decisions = new DecisionsRepository(pg.database, audit);
      await seedDocuments(pg.database, applicationId);
      await pg.database.$client.query(
        `update applications set status = 'submitted' where id = '${applicationId}'`,
      );

      // Another request is uploading a newer document, as create() does.
      const other = await holdTransaction(
        pg.connect,
        `select 1 from applications where id = '${applicationId}' for update;
         insert into application_documents
           (id, application_id, type, original_name, path, mime_type, size_bytes, status, uploaded_by, uploaded_at)
         values (gen_random_uuid(), '${applicationId}', 'photo', 'photo.png', 'e5f6.png',
           'image/png', 2048, 'pending', '${ownerId}', now());`,
      );
      const admission = decisions.create({
        applicationId,
        decision: 'admitted',
        reason: null,
        decidedBy: ownerId,
      });
      expect(await isWaiting(admission)).toBe(true);

      await other.commit();
      await expect(admission).rejects.toThrow(
        expect.objectContaining({ rule: 'documents-not-verified' }),
      );
    });

    it('takes only one of two simultaneous replacements', async () => {
      const documents = new ApplicationDocumentsRepository(pg.database, audit);
      await pg.database.insert(applicationDocuments).values({
        ...document(),
        status: 'rejected',
        uploadedAt: new Date('2026-11-27T08:00:00.000Z'),
      });
      await pg.database.$client.query(
        `update applications set status = 'submitted' where id = '${applicationId}'`,
      );

      const results = await Promise.allSettled([
        documents.create(document(), { replacementOnly: true }),
        documents.create(document(), { replacementOnly: true }),
      ]);

      expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
      expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
        rule: 'replacement-not-allowed',
      });
    });

    it('waits for a replacement being uploaded, then refuses another', async () => {
      const documents = new ApplicationDocumentsRepository(pg.database, audit);
      await pg.database.insert(applicationDocuments).values({
        ...document(),
        status: 'rejected',
        uploadedAt: new Date('2026-11-27T08:00:00.000Z'),
        createdAt: new Date('2026-11-27T08:00:00.000Z'),
      });
      await pg.database.$client.query(
        `update applications set status = 'submitted' where id = '${applicationId}'`,
      );

      // Another request is inserting a replacement, as create() does.
      const other = await holdTransaction(
        pg.connect,
        `select 1 from applications where id = '${applicationId}' for update;
         insert into application_documents
           (id, application_id, type, original_name, path, mime_type, size_bytes, status, uploaded_by, uploaded_at)
         values (gen_random_uuid(), '${applicationId}', 'identification', 'id.pdf', 'c3d4.pdf',
           'application/pdf', 2048, 'pending', '${ownerId}', now());`,
      );
      const upload = documents.create(document(), { replacementOnly: true });
      expect(await isWaiting(upload)).toBe(true);

      await other.commit();
      await expect(upload).rejects.toThrow(
        expect.objectContaining({ rule: 'replacement-not-allowed' }),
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

  it('assigns no teacher whose account is being deactivated', async () => {
    const sections = new SectionsRepository(pg.database, audit);
    const teacher = await seedTeacher(pg.database);
    const sectionId = await seedSection(pg.database, await seedTerm(pg.database));

    const other = await holdTransaction(
      pg.connect,
      `select 1 from users where id = '${teacher.userId}' for update;
       update users set deactivated_at = now() where id = '${teacher.userId}';`,
    );
    const assign = sections.assignTeacher(sectionId, teacher.id);
    expect(await isWaiting(assign)).toBe(true);

    await other.commit();
    await expect(assign).rejects.toThrow(expect.objectContaining({ rule: 'record-deactivated' }));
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

  it("makes an upload and a review wait for the requirement's row, and the later one wins", async () => {
    const repository = new StudentRequirementsRepository(pg.database, audit);
    const { id: studentId } = await seedStudent(pg.database);
    const staffId = await seedUser(pg.database);
    const studentRequirementId = await seedStudentRequirement(
      pg.database,
      studentId,
      await seedRequirement(pg.database, 'FORM_137'),
    );
    const key = { studentId, studentRequirementId };
    const hold = (status: string) =>
      holdTransaction(
        pg.connect,
        `select 1 from student_requirements where id = '${studentRequirementId}' for update;
         update student_requirements set status = '${status}' where id = '${studentRequirementId}';`,
      );
    const status = async () =>
      (await pg.database.select().from(studentRequirements)).map((row) => row.status);

    const reviewing = await hold('approved');
    const upload = repository.createUpload({
      ...key,
      originalName: 'form.pdf',
      path: 'a.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      uploadedBy: staffId,
    });
    expect(await isWaiting(upload)).toBe(true);
    await reviewing.commit();
    await upload;
    await expect(status()).resolves.toEqual(['submitted']);

    const uploading = await hold('submitted');
    const review = repository.createReview({
      ...key,
      decision: 'rejected',
      remarks: null,
      reviewedBy: staffId,
    });
    expect(await isWaiting(review)).toBe(true);
    await uploading.commit();
    await review;
    await expect(status()).resolves.toEqual(['rejected']);
  });

  it('adds a requirement once when two syncs run at once', async () => {
    const repository = new StudentRequirementsRepository(pg.database, audit);
    const { id: studentId } = await seedStudent(pg.database);
    const requirementId = await seedRequirement(pg.database, 'FORM_137');

    const other = await holdTransaction(
      pg.connect,
      `select 1 from students where id = '${studentId}' for update;
       insert into student_requirements (id, student_id, requirement_id, updated_at)
       values ('other', '${studentId}', '${requirementId}', now());`,
    );
    const sync = repository.sync(studentId);
    expect(await isWaiting(sync)).toBe(true);

    await other.commit();
    await expect(sync).resolves.toEqual([]);
  });

  describe('enrollments', () => {
    let enrollments: EnrollmentsRepository;
    let curriculumId: string;
    let termId: string;
    let enrolledBy: string;

    beforeEach(async () => {
      enrollments = new EnrollmentsRepository(
        pg.database,
        audit,
        new ConfigService({ app: { privacyNoticeVersion: '2026-1' } }),
      );
      curriculumId = await seedCurriculum(pg.database, await seedCourse(pg.database));
      termId = await seedTerm(pg.database);
      enrolledBy = await seedUser(pg.database);
    });

    const student = async () => {
      const { id } = await seedStudent(pg.database);
      await pg.database
        .update(students)
        .set({ consentVersion: '2026-1' })
        .where(eq(students.id, id));
      await seedStudentCurriculum(pg.database, id, curriculumId);
      return id;
    };
    const section = async (capacity = 40) => {
      const id = await seedSection(pg.database, termId);
      const [row] = await pg.database
        .update(sectionsTable)
        .set({ capacity })
        .where(eq(sectionsTable.id, id))
        .returning();
      await seedCurriculumSubject(pg.database, curriculumId, row?.subjectId ?? '');
      return id;
    };
    const enroll = (studentId: string, sectionId: string) =>
      enrollments.enroll({ studentId, sectionId, reason: 'Regular load.', enrolledBy });
    /** Both wait behind the row, so they really overlap. Returns the one refusal. */
    const race = async (table: string, id: string, start: () => Promise<unknown>[]) => {
      const other = await holdTransaction(
        pg.connect,
        `select 1 from ${table} where id = '${id}' for update;`,
      );
      const racing = Promise.allSettled(start());
      expect(await isWaiting(racing)).toBe(true);
      await other.commit();
      const results = await racing;
      expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
      return results.find((result) => result.status === 'rejected')?.reason as unknown;
    };

    it('gives the last seat to one of two students', async () => {
      const sectionId = await section(1);
      const both = [await student(), await student()];

      await expect(
        race('sections', sectionId, () => both.map((id) => enroll(id, sectionId))),
      ).resolves.toMatchObject({ rule: 'section-full' });
    });

    it('judges two enrollments of one student one after the other', async () => {
      const studentId = await student();
      const both = [await section(), await section()];
      await pg.database.$client.query('update terms set default_unit_limit = 3');

      await expect(
        race('students', studentId, () => both.map((id) => enroll(studentId, id))),
      ).resolves.toMatchObject({ rule: 'unit-limit-exceeded' });
    });

    it('drops no one once the grades being submitted commit', async () => {
      const sectionId = await section();
      const id = await seedEnrollment(pg.database, await student(), sectionId);
      const other = await holdTransaction(
        pg.connect,
        `select 1 from sections where id = '${sectionId}' for update;
         update sections set grades_submitted_at = now() where id = '${sectionId}';`,
      );
      const drop = enrollments.drop(id, 'Late.');
      expect(await isWaiting(drop)).toBe(true);

      await other.commit();
      await expect(drop).rejects.toThrow(expect.objectContaining({ rule: 'grades-locked' }));
    });
  });

  describe('grades', () => {
    let repository: SectionGradesRepository;
    let sectionId: string;
    let enrollmentId: string;
    let userId: string;

    beforeEach(async () => {
      repository = new SectionGradesRepository(
        pg.database,
        audit,
        new ConfigService({ grades: gradesConfig() }),
      );
      sectionId = await seedSection(pg.database, await seedTerm(pg.database));
      const teacher = await seedTeacher(pg.database);
      userId = teacher.userId;
      await pg.database
        .update(sectionsTable)
        .set({ teacherId: teacher.id })
        .where(eq(sectionsTable.id, sectionId));
      enrollmentId = await seedEnrollment(
        pg.database,
        (await seedStudent(pg.database)).id,
        sectionId,
      );
    });

    /** Another request changes the section while `write` runs. Returns `write`'s refusal. */
    const behind = async (change: string, write: () => Promise<unknown>) => {
      const other = await holdTransaction(
        pg.connect,
        `select 1 from sections where id = '${sectionId}' for update;
         update sections set ${change} where id = '${sectionId}';`,
      );
      const writing = write();
      expect(await isWaiting(writing)).toBe(true);
      await other.commit();
      return writing.catch((error: unknown) => error);
    };
    const save = () => repository.save(sectionId, [{ enrollmentId, grade: '1.50' }], userId);

    it('saves none once the submit commits', async () => {
      await expect(behind('grades_submitted_at = now()', save)).resolves.toMatchObject({
        rule: 'grades-locked',
      });
    });

    it('submits once', async () => {
      await save();
      await expect(
        behind('grades_submitted_at = now()', () => repository.submit(sectionId, userId)),
      ).resolves.toMatchObject({ rule: 'grades-locked' });
    });

    it('saves and submits none for a teacher who was just replaced', async () => {
      await expect(behind('teacher_id = null', save)).resolves.toMatchObject({ status: 403 });
      const { id } = await seedTeacher(pg.database, {});
      await expect(
        behind(`teacher_id = '${id}'`, () => repository.submit(sectionId, userId)),
      ).resolves.toMatchObject({ status: 403 });
    });
  });

  it('posts no announcement for a teacher who was just replaced', async () => {
    const repository = new ClassAnnouncementsRepository(pg.database, audit);
    const sectionId = await seedSection(pg.database, await seedTerm(pg.database));
    const { id: teacherId, userId } = await seedTeacher(pg.database);
    await pg.database
      .update(sectionsTable)
      .set({ teacherId })
      .where(eq(sectionsTable.id, sectionId));
    const other = await holdTransaction(
      pg.connect,
      `select 1 from sections where id = '${sectionId}' for update;
       update sections set teacher_id = null where id = '${sectionId}';`,
    );
    const posting = repository.create(
      { sectionId, userId, now: new Date() },
      { title: 'Quiz', body: 'Friday.', publishedAt: null },
    );
    expect(await isWaiting(posting)).toBe(true);

    await other.commit();
    await expect(posting).rejects.toMatchObject({ status: 403 });
  });

  it('records no attendance for a teacher who was just replaced', async () => {
    const repository = new SectionAttendanceRepository(pg.database, audit);
    const sectionId = await seedSection(pg.database, await seedTerm(pg.database));
    const { id: teacherId, userId } = await seedTeacher(pg.database);
    await pg.database
      .update(sectionsTable)
      .set({ teacherId })
      .where(eq(sectionsTable.id, sectionId));
    const enrollmentId = await seedEnrollment(
      pg.database,
      (await seedStudent(pg.database)).id,
      sectionId,
    );
    const other = await holdTransaction(
      pg.connect,
      `select 1 from sections where id = '${sectionId}' for update;
       update sections set teacher_id = null where id = '${sectionId}';`,
    );
    const recording = repository.record(
      { sectionId, date: '2027-09-01', recordedBy: userId, today: '2027-09-01' },
      [{ enrollmentId, status: 'present', remarks: null }],
    );
    expect(await isWaiting(recording)).toBe(true);

    await other.commit();
    await expect(recording).rejects.toMatchObject({ status: 403 });
  });
});
