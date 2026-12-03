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
import { students } from '../src/database/schemas/students/student.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { seedEnrollment, seedSection, seedStudent, seedTeacher, seedTerm } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Enrollments (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let admin: string;
  let termId: string;
  let student: string;
  let studentId: string;
  let sectionId: string;
  let enrollmentId: string;
  let othersId: string;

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

  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string) =>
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
    const teacherAccount = await account('teacher@example.com', 'teacher');
    const studentAccount = await account('student@example.com', 'student');
    teacher = teacherAccount.token;
    student = studentAccount.token;

    termId = await seedTerm(database);
    sectionId = await seedSection(database, termId);
    const { id: teacherId } = await seedTeacher(database, { userId: teacherAccount.id });
    await database.update(sections).set({ teacherId }).where(eq(sections.id, sectionId));
    studentId = (await seedStudent(database)).id;
    await database
      .update(students)
      .set({ userId: studentAccount.id })
      .where(eq(students.id, studentId));
    enrollmentId = await seedEnrollment(database, studentId, sectionId);
    const classmate = await seedStudent(database);
    othersId = await seedEnrollment(database, classmate.id, await seedSection(database, termId));
  });

  afterAll(async () => {
    await app.close();
  });

  const missing = '00000000-0000-4000-8000-000000000000';

  it('lets students and teachers read only their own, without staff notes', async () => {
    for (const token of [student, teacher]) {
      await call('get', 'enrollments', token)
        .expect(200)
        .expect(({ body: page }) => {
          expect(page).toMatchObject({ data: [{ id: enrollmentId }], meta: { total: 1 } });
          expect(JSON.stringify(page)).not.toContain('Seeded.');
        });
      await call('get', `enrollments/${enrollmentId}`, token)
        .expect(200)
        .expect(({ body }) => expect(body).not.toHaveProperty('reason'));
      await call('get', `enrollments/${othersId}`, token).expect(404);
      await call('get', `enrollments?filter[sectionId]=${sectionId}`, token).expect(200);
      await call('get', 'enrollments?include=student', token).expect(422);

      await call('post', 'enrollments', token)
        .send({ studentId, sectionId, reason: 'Mine.' })
        .expect(403);
      await call('post', `enrollments/${enrollmentId}/drop`, token)
        .send({ reason: 'x' })
        .expect(403);
    }
    await call('get', 'enrollments', admin).expect(403);
    await call('get', `enrollments/${enrollmentId}`, admin).expect(403);
  });

  it('lets the registrar read, enroll under the rules, and drop', async () => {
    await call('get', 'enrollments?include=student,section,term&filter[status]=enrolled', registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 2 } }));
    await call('get', 'enrollments?filter[status]=gone', registrar).expect(422);
    await call('get', `enrollments/${missing}`, registrar).expect(404);

    await call('post', 'enrollments', registrar).send({}).expect(422);
    await call('post', 'enrollments', registrar)
      .send({ studentId, sectionId: missing, reason: 'x' })
      .expect(422);
    await call('post', 'enrollments', registrar)
      .send({ studentId, sectionId, reason: 'x' })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'already-enrolled', enrollmentId }));

    await call('post', `enrollments/${enrollmentId}/drop`, registrar)
      .send({ reason: ' ' })
      .expect(422);
    await call('post', `enrollments/${missing}/drop`, registrar).send({ reason: 'x' }).expect(404);
    await call('post', `enrollments/${enrollmentId}/drop`, registrar)
      .send({ reason: 'Left.' })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'dropped', reason: 'Left.' }));

    // No update or delete.
    await call('patch', `enrollments/${enrollmentId}`, registrar).send({}).expect(404);
    await call('delete', `enrollments/${enrollmentId}`, registrar).expect(404);
  });

  it('lets only the registrar manage load overrides', async () => {
    const body = { studentId, termId, unitLimit: 24, reason: 'Graduating.' };
    for (const token of [student, teacher, admin]) {
      await call('get', 'load-overrides', token).expect(403);
      await call('get', `load-overrides/${missing}`, token).expect(403);
      await call('post', 'load-overrides', token).send(body).expect(403);
      await call('patch', `load-overrides/${missing}`, token).send(body).expect(403);
    }
    for (const unitLimit of [0, 25, 3.5]) {
      await call('post', 'load-overrides', registrar)
        .send({ ...body, unitLimit })
        .expect(422);
    }
    const id = idOf(await call('post', 'load-overrides', registrar).send(body).expect(201));
    await call('post', 'load-overrides', registrar).send(body).expect(409);
    await call('patch', `load-overrides/${id}`, registrar).send({ unitLimit: 21 }).expect(422);
    await call('patch', `load-overrides/${id}`, registrar)
      .send({ unitLimit: 25, reason: 'x' })
      .expect(422);
    await call('patch', `load-overrides/${id}`, registrar)
      .send({ unitLimit: 21, reason: 'Corrected.' })
      .expect(200)
      .expect(({ body: updated }) => expect(updated).toMatchObject({ id, unitLimit: 21 }));
    await call(
      'get',
      `load-overrides?include=student,term&filter[studentId]=${studentId}`,
      registrar,
    )
      .expect(200)
      .expect(({ body: page }) =>
        expect(page).toMatchObject({
          data: [{ id, student: { id: studentId }, term: { id: termId } }],
        }),
      );
    await call('delete', `load-overrides/${id}`, registrar).expect(404);
  });
});
