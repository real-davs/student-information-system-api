import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuditService } from '../src/audit-log/audit.service.js';
import { insertStudent } from '../src/students/students.repository.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { seedApplicant, seedCourse, seedCurriculum } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Students (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let admin: string;
  let student: string;
  let studentId: string;
  let courseId: string;
  let curriculumId: string;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];

  const account = async (email: string, roles: RoleEnum[]) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Maria Dela Cruz',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles,
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return { id, token: tokenBody(signedIn).token };
  };

  const call = (method: 'get' | 'post' | 'patch', path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();

    ({ token: registrar } = await account('registrar@example.com', ['registrar']));
    ({ token: admin } = await account('admin@example.com', ['admin']));

    // An admitted student, keeping the applicant role, as the admitting decision leaves them.
    const { id: userId, token } = await account('maria@example.com', ['applicant', 'student']);
    student = token;
    courseId = await seedCourse(database);
    curriculumId = await seedCurriculum(database, courseId);
    const applicantId = await seedApplicant(database, userId);
    ({ id: studentId } = await database.transaction((tx) =>
      insertStudent(tx, app.get(AuditService), {
        userId,
        applicantId,
        courseId,
        admissionSchoolYear: 2027,
        curriculumId,
        assignedBy: null,
      }),
    ));
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets the registrar list and read students, and a student only their own', async () => {
    const list = await call('get', 'students?include=course&filter[name]=maria', registrar).expect(
      200,
    );
    expect(list.body).toMatchObject({
      data: [
        {
          id: studentId,
          studentNumber: '2027-00001',
          name: 'Maria Dela Cruz',
          email: 'maria@example.com',
          hasCurrentConsent: false,
          currentCurriculumId: curriculumId,
          course: { id: courseId },
        },
      ],
      meta: { total: 1 },
    });
    await call('get', `students/${studentId}`, registrar).expect(200);
    await call('get', 'students/00000000-0000-4000-8000-000000000000', registrar).expect(404);

    const own = await call('get', 'students/me', student).expect(200);
    expect(own.body).toMatchObject({ id: studentId, studentNumber: '2027-00001' });
    await call('get', 'students', student).expect(403);
    await call('get', `students/${studentId}`, student).expect(403);
    await call('get', 'students/me', registrar).expect(403);
    await call('get', 'students', admin).expect(403);
  });

  it('updates only the year level and status', async () => {
    const updated = await call('patch', `students/${studentId}`, registrar)
      .send({ yearLevel: 'second', status: 'active' })
      .expect(200);
    expect(updated.body).toMatchObject({ yearLevel: 'second', status: 'active' });

    await call('patch', `students/${studentId}`, registrar)
      .send({ yearLevel: 'sixth' })
      .expect(422);
    await call('patch', `students/${studentId}`, student).send({ yearLevel: 'third' }).expect(403);
  });

  it('changes the curriculum to another published version of the course, with a reason', async () => {
    const revised = await seedCurriculum(database, courseId, { intakeSchoolYear: 2028 });

    await call('post', `students/${studentId}/change-curriculum`, registrar)
      .send({ curriculumId: revised })
      .expect(422);
    await call('post', `students/${studentId}/change-curriculum`, registrar)
      .send({ curriculumId, reason: 'Same one' })
      .expect(422);
    await call('post', `students/${studentId}/change-curriculum`, student)
      .send({ curriculumId: revised, reason: 'Revised' })
      .expect(403);

    const changed = await call('post', `students/${studentId}/change-curriculum`, registrar)
      .send({ curriculumId: revised, reason: 'Moved to the revised curriculum' })
      .expect(200);
    expect(changed.body).toMatchObject({ currentCurriculumId: revised });
  });

  it('records consent for the current privacy notice only, once', async () => {
    const outdated = await call('post', `students/${studentId}/consent`, registrar)
      .send({ version: '2025-1' })
      .expect(422);
    expect(outdated.body).toMatchObject({ errors: [{ path: 'version' }] });
    await call('post', `students/${studentId}/consent`, student)
      .send({ version: '2026-1' })
      .expect(403);

    const recorded = await call('post', `students/${studentId}/consent`, registrar)
      .send({ version: '2026-1' })
      .expect(200);
    expect(recorded.body).toMatchObject({ consentVersion: '2026-1', hasCurrentConsent: true });

    const again = await call('post', `students/${studentId}/consent`, registrar)
      .send({ version: '2026-1' })
      .expect(409);
    expect(again.body).toMatchObject({ rule: 'consent-already-recorded' });
  });
});
