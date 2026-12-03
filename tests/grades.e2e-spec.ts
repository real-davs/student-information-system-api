import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { sections } from '../src/database/schemas/sections/section.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { seedEnrollment, seedSection, seedStudent, seedTeacher, seedTerm } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Grades (e2e)', () => {
  const password = 'correct horse battery';
  const missing = '00000000-0000-4000-8000-000000000000';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let otherTeacher: string;
  let student: string;
  let admin: string;
  let sectionId: string;
  let untaughtId: string;
  let first: string;
  let second: string;

  const account = async (email: string, held?: RoleEnum) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
    });
    if (held) await app.get(UserRolesService).grant(id, held);
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);

    return { id, token: tokenBody(signedIn).token };
  };

  const call = (method: 'get' | 'post' | 'put', path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const { database } = await createTestDatabase();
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

    registrar = (await account('registrar@example.com', 'registrar')).token;
    admin = (await account('admin@example.com', 'admin')).token;
    student = (await account('student@example.com', 'student')).token;
    const teacherAccount = await account('teacher@example.com', 'teacher');
    teacher = teacherAccount.token;
    const otherAccount = await account('other@example.com', 'teacher');
    otherTeacher = otherAccount.token;
    await seedTeacher(database, { userId: otherAccount.id });

    const termId = await seedTerm(database);
    sectionId = await seedSection(database, termId);
    untaughtId = await seedSection(database, termId);
    const { id: teacherId } = await seedTeacher(database, { userId: teacherAccount.id });
    await database.update(sections).set({ teacherId }).where(eq(sections.id, sectionId));
    first = await seedEnrollment(database, (await seedStudent(database)).id, sectionId);
    second = await seedEnrollment(database, (await seedStudent(database)).id, sectionId);
  });

  afterAll(async () => {
    await app.close();
  });

  const path = (id = sectionId, action = '') => `sections/${id}/grades${action}`;
  const save = (rows: unknown, token = teacher, id = sectionId) =>
    call('put', path(id), token).send({ grades: rows });
  const rows = () => [{ enrollmentId: first, grade: 1.5 }];

  it("refuses other teachers' sections, and sections with no teacher", async () => {
    for (const [token, id] of [
      [otherTeacher, sectionId],
      [teacher, untaughtId],
    ] as const) {
      await call('get', path(id), token).expect(403);
      await save(rows(), token, id).expect(403);
      await call('post', path(id, '/submit'), token).expect(403);
    }
  });

  it('lets the registrar only read and unlock, the teacher not unlock, and others nothing', async () => {
    await call('get', path(), registrar).expect(200);
    await save(rows(), registrar).expect(403);
    await call('post', path(sectionId, '/submit'), registrar).expect(403);
    await call('post', path(sectionId, '/unlock'), teacher).send({ reason: 'x' }).expect(403);
    for (const token of [student, admin]) {
      await call('get', path(), token).expect(403);
      await save(rows(), token).expect(403);
      await call('post', path(sectionId, '/submit'), token).expect(403);
      await call('post', path(sectionId, '/unlock'), token).send({ reason: 'x' }).expect(403);
    }
  });

  it('answers 404 for a missing section', async () => {
    await call('get', path(missing), registrar).expect(404);
    await save(rows(), teacher, missing).expect(404);
    await call('post', path(missing, '/submit'), teacher).expect(404);
    await call('post', path(missing, '/unlock'), registrar).send({ reason: 'x' }).expect(404);
  });

  it('refuses invalid rows', async () => {
    const enrollmentId = first;
    for (const [sent, field] of [
      [[], 'grades'],
      [[{ enrollmentId }], 'grades.0.grade'],
      [[{ enrollmentId, grade: null }], 'grades.0.grade'],
      [[{ enrollmentId, grade: '1.50', incomplete: true }], 'grades.0.grade'],
      [[{ enrollmentId, incomplete: false }], 'grades.0.incomplete'],
      [[{ enrollmentId, grade: '4.00' }], 'grades.0.grade'],
      [[{ enrollmentId, grade: 1.501 }], 'grades.0.grade'],
      [[{ enrollmentId, grade: '1e0' }], 'grades.0.grade'],
      [[{ enrollmentId: missing, grade: 1 }], 'grades.0.enrollmentId'],
      [[rows()[0], rows()[0]], 'grades.1.enrollmentId'],
    ] as const) {
      await save(sent)
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: field }] }));
    }
    await call('post', path(sectionId, '/unlock'), registrar).send({ reason: ' ' }).expect(422);
  });

  it('saves, submits, then refuses edits and drops until unlocked', async () => {
    await save(rows())
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ sectionId, submittedAt: null });
        expect((body as { rows: unknown[] }).rows).toHaveLength(2);
        expect((body as { rows: unknown[] }).rows).toContainEqual(
          expect.objectContaining({ enrollmentId: first, grade: '1.50', remarks: 'passed' }),
        );
      });
    await call('post', path(sectionId, '/submit'), teacher)
      .expect(409)
      .expect(({ body }) =>
        expect(body).toMatchObject({ rule: 'grades-missing', missing: [second] }),
      );
    await save([{ enrollmentId: second, incomplete: true }]).expect(200);
    await call('post', path(sectionId, '/submit'), teacher)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ submittedAt: expect.any(String) as unknown }),
      );

    const locked = ({ body }: { body: unknown }) =>
      expect(body).toMatchObject({ rule: 'grades-locked' });
    await save(rows()).expect(409).expect(locked);
    await call('post', path(sectionId, '/submit'), teacher).expect(409).expect(locked);
    await call('post', `enrollments/${first}/drop`, registrar)
      .send({ reason: 'Left.' })
      .expect(409)
      .expect(locked);

    await call('post', path(sectionId, '/unlock'), registrar)
      .send({ reason: 'Wrong grade.' })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ submittedAt: null }));
    await save([{ enrollmentId: first, grade: '5' }])
      .expect(200)
      .expect(({ body }) =>
        expect((body as { rows: unknown[] }).rows).toContainEqual(
          expect.objectContaining({ enrollmentId: first, grade: '5.00', remarks: 'failed' }),
        ),
      );
  });
});
