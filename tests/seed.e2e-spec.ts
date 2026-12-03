import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { applicants } from '../src/database/schemas/applicants/applicant.js';
import { applicationDecisions } from '../src/database/schemas/applications/application-decision.js';
import { applicationDocuments } from '../src/database/schemas/applications/application-document.js';
import { applications } from '../src/database/schemas/applications/application.js';
import { courses } from '../src/database/schemas/catalog/course.js';
import { curriculumRequisites } from '../src/database/schemas/catalog/curriculum-requisite.js';
import { curriculumSubjects } from '../src/database/schemas/catalog/curriculum-subject.js';
import { curricula } from '../src/database/schemas/catalog/curriculum.js';
import { subjects } from '../src/database/schemas/catalog/subject.js';
import { teachers } from '../src/database/schemas/catalog/teacher.js';
import { terms } from '../src/database/schemas/catalog/term.js';
import { enrollments } from '../src/database/schemas/enrollments/enrollment.js';
import { sections } from '../src/database/schemas/sections/section.js';
import { students } from '../src/database/schemas/students/student.js';
import { users } from '../src/database/schemas/users/user.js';
import { role } from '../src/lib/enums/role.js';
import { defined } from '../src/lib/utils.js';
import { seedDemoAdmissions } from '../src/scripts/seed/demo-admissions.js';
import { demoEmail } from '../src/scripts/seed/demo-catalog.js';
import { seedDemoData } from '../src/scripts/seed/demo-data.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { auditEntries } from './helpers/audit.js';
import { tokenBody } from './helpers/body.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Demo seed (e2e)', () => {
  const storageRoot = mkdtempSync(join(tmpdir(), 'seed-'));
  const mailbox = new InMemoryMailTransport();
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let app: NestExpressApplication;

  const signIn = async (email: string) =>
    tokenBody(
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email, password: 'password' })
        .expect(200),
    ).token;

  beforeAll(async () => {
    vi.stubEnv('STORAGE_ROOT', storageRoot);
    testDatabase = await createTestDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(testDatabase.database)
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await app.close();
    await testDatabase.close();
    rmSync(storageRoot, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it('seeds a working login per role', async () => {
    await seedDemoData(app);

    for (const held of Object.values(role)) {
      // oxlint-disable-next-line no-await-in-loop
      await signIn(demoEmail(held));
      // oxlint-disable-next-line no-await-in-loop
      const user = await app.get(UsersRepository).findByEmail(demoEmail(held));
      expect(user).toMatchObject({ roles: [held], emailVerifiedAt: expect.any(String) as unknown });
    }
  });

  it('seeds the catalog, a published curriculum, the current term and sections', async () => {
    const { database } = testDatabase;
    await seedDemoData(app);

    await expect(database.$count(subjects)).resolves.toBe(16);
    await expect(database.$count(curriculumSubjects)).resolves.toBe(16);
    await expect(database.$count(curriculumRequisites)).resolves.toBe(8);
    const registrar = defined(
      await app.get(UsersRepository).findByEmail(demoEmail(role.Registrar)),
    );
    await expect(database.select().from(curricula)).resolves.toMatchObject([
      { intakeSchoolYear: 2026, status: 'published', publishedBy: registrar.id },
    ]);
    await expect(database.select().from(terms)).resolves.toMatchObject([
      { schoolYear: 2026, term: 'first', isCurrent: true },
    ]);

    const [teacher] = await database.select().from(teachers);
    expect(teacher).toMatchObject({ employeeNumber: 'EMP-00001' });
    const offered = await database
      .select({ code: subjects.code, teacherId: sections.teacherId, capacity: sections.capacity })
      .from(sections)
      .innerJoin(subjects, eq(sections.subjectId, subjects.id));
    expect(offered).toHaveLength(6);
    for (const section of offered) {
      expect(section.capacity).toBe(40);
      expect(section.teacherId).toBe(section.code.startsWith('CS') ? teacher?.id : null);
    }
  });

  it('seeds a student with classes, and finishes one left without them', async () => {
    const { database } = testDatabase;
    await seedDemoData(app);
    await database.delete(enrollments);
    const created = await seedDemoData(app);
    expect(created).toMatchObject({ students: [] });
    expect(created['enrollments']).toHaveLength(6);

    const token = await signIn(demoEmail(role.Student));
    const read = (path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1/students/me/${path}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    for (const path of ['schedule', 'grades', 'attendance']) {
      // oxlint-disable-next-line no-await-in-loop
      expect((await read(path)).body).toHaveLength(6);
    }
    expect((await read('requirements')).body).toHaveProperty(['meta', 'total'], 4);
    expect((await read('enrollment-status')).body).toHaveProperty('cleared', true);
    const { subjects: progress } = (await read('curriculum')).body as {
      subjects: { progress: string }[];
    };
    expect(progress.filter((subject) => subject.progress === 'in-progress')).toHaveLength(6);

    // Dropping them all is the developer's choice: the seed leaves it.
    await database.update(enrollments).set({ status: 'dropped', droppedAt: new Date() });
    expect((await seedDemoData(app))['enrollments']).toEqual([]);
  });

  it('finishes a curriculum left as a draft, and keeps a chosen current term and edits', async () => {
    const { database } = testDatabase;
    await seedDemoData(app);
    await database.delete(curriculumRequisites);
    await database.update(curricula).set({ status: 'draft' });
    await database.update(terms).set({ isCurrent: false });
    await database.insert(terms).values({
      schoolYear: 2027,
      term: 'first',
      startsOn: '2027-08-02',
      endsOn: '2027-12-17',
      isCurrent: true,
    });
    await database.update(courses).set({ name: 'Edited name', deletedAt: new Date() });

    await seedDemoData(app);

    await expect(database.$count(curriculumRequisites)).resolves.toBe(8);
    await expect(database.select().from(curricula)).resolves.toMatchObject([
      { status: 'published' },
    ]);
    await expect(
      database.select().from(terms).where(eq(terms.isCurrent, true)),
    ).resolves.toMatchObject([{ schoolYear: 2027 }]);
    await expect(database.select().from(courses)).resolves.toMatchObject([
      { name: 'Edited name', deletedAt: expect.any(Date) as unknown },
    ]);
  });

  it('refuses demo admissions without the demo data', async () => {
    await expect(seedDemoAdmissions(app)).rejects.toThrow('Seed the demo data');
  });

  it('seeds applications in every status with their documents and history, emailing nobody', async () => {
    const { database } = testDatabase;
    mailbox.clear();
    await seedDemoData(app);
    await seedDemoAdmissions(app);

    const rows = await database.select().from(applications);
    const total = (status: string) => rows.filter((row) => row.status === status).length;
    expect(rows).toHaveLength(13);
    expect({
      draft: total('draft'),
      submitted: total('submitted'),
      review: total('under-review'),
      admitted: total('admitted'),
      waitlisted: total('waitlisted'),
      rejected: total('rejected'),
    }).toEqual({ draft: 2, submitted: 4, review: 3, admitted: 2, waitlisted: 1, rejected: 1 });
    await expect(database.$count(applicationDecisions)).resolves.toBe(4);
    await expect(database.$count(students)).resolves.toBe(3);

    const registrar = defined(
      await app.get(UsersRepository).findByEmail(demoEmail(role.Registrar)),
    );
    const entries = await auditEntries(database);
    expect(entries.filter((entry) => entry.event === 'submitted')).toHaveLength(11);
    const decided = entries.filter((entry) => entry.event === 'decided');
    expect(decided).toHaveLength(4);
    expect(decided.every((entry) => entry.causerId === registrar.id)).toBe(true);
    const submitted = entries.find((entry) => entry.event === 'submitted');
    expect(submitted?.causerId).not.toBe(registrar.id);

    const token = await signIn(demoEmail(role.Registrar));
    const summary = await request(app.getHttpServer())
      .get('/api/v1/admissions/summary')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const { submissionsPerWeek } = summary.body as {
      submissionsPerWeek: { count: number }[];
    };
    expect(submissionsPerWeek.slice(-6).map(({ count }) => count)).toEqual([1, 2, 2, 2, 2, 2]);

    const [document] = await database.select().from(applicationDocuments);
    const { applicationId, id } = defined(document);
    const link = await request(app.getHttpServer())
      .get(`/api/v1/applications/${applicationId}/documents/${id}/download`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const { pathname, search } = new URL((link.body as { url: string }).url);
    await request(app.getHttpServer()).get(`${pathname}${search}`).expect(200);

    mailbox.assertNotSent();
  });

  it('changes nothing the second time', async () => {
    const { database } = testDatabase;
    await seedDemoData(app);
    await seedDemoAdmissions(app);
    const before = [(await auditEntries(database)).length, await database.$count(users)];
    const documents = await database.$count(applicationDocuments);

    const created = await seedDemoData(app);

    expect(Object.values(created).flat()).toEqual([]);
    await expect(seedDemoAdmissions(app)).resolves.toEqual([]);
    expect([(await auditEntries(database)).length, await database.$count(users)]).toEqual(before);
    await expect(database.$count(applicationDocuments)).resolves.toBe(documents);
    await expect(database.$count(applicants)).resolves.toBe(14);
  });
});
