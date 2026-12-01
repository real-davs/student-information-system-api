import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Courses and subjects (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let admin: string;
  let applicant: string;
  let dit: string;
  let dom: string;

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

    return tokenBody(signedIn).token;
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

    registrar = await account('registrar@example.com', 'registrar');
    teacher = await account('teacher@example.com', 'teacher');
    admin = await account('admin@example.com', 'admin');
    applicant = await account('applicant@example.com');

    dit = idOf(
      await call('post', 'departments', registrar)
        .send({ code: 'DIT', name: 'Department of Information Technology' })
        .expect(201),
    );
    dom = idOf(
      await call('post', 'departments', registrar)
        .send({ code: 'DOM', name: 'Department of Management' })
        .expect(201),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('courses', () => {
    it('lets the registrar manage courses and teachers read them', async () => {
      const id = idOf(
        await call('post', 'courses', registrar)
          .send({
            departmentId: dit,
            code: 'BSCS',
            name: 'Bachelor of Science in Computer Science',
          })
          .expect(201),
      );

      await call('patch', `courses/${id}`, registrar)
        .send({ name: 'Bachelor of Science in Computing' })
        .expect(200);
      await call('get', `courses/${id}`, teacher)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ code: 'BSCS', departmentId: dit }));
      await call('post', 'courses', teacher)
        .send({ departmentId: dit, code: 'X', name: 'Bachelor of X' })
        .expect(403);
      await call('post', `courses/${id}/deactivate`, teacher).expect(403);
      await call('get', 'courses?filter[trashed]=with', teacher).expect(422);
    });

    it('refuses an abbreviation, a missing department and a duplicate code', async () => {
      await call('post', 'courses', registrar)
        .send({ departmentId: dit, code: 'BSIT', name: 'BSIT' })
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: 'name' }] }));
      await call('post', 'courses', registrar)
        .send({ code: 'BSIT', name: 'Bachelor of Science in IT' })
        .expect(422);
      await call('post', 'courses', registrar)
        .send({
          departmentId: '00000000-0000-4000-8000-000000000000',
          code: 'BSIT',
          name: 'Bachelor of Science in IT',
        })
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: 'departmentId' }] }));

      await call('post', 'courses', registrar)
        .send({ departmentId: dit, code: 'BSIT', name: 'Bachelor of Science in IT' })
        .expect(201);
      await call('post', 'courses', registrar)
        .send({ departmentId: dit, code: 'BSIT', name: 'Bachelor of Science in IT Again' })
        .expect(409);
    });

    it('refuses a deactivated department with record-deactivated', async () => {
      const closed = idOf(
        await call('post', 'departments', registrar)
          .send({ code: 'OLD', name: 'Department of Old Things' })
          .expect(201),
      );
      await call('post', `departments/${closed}/deactivate`, registrar).expect(200);

      await call('post', 'courses', registrar)
        .send({ departmentId: closed, code: 'BSOT', name: 'Bachelor of Old Things' })
        .expect(409)
        .expect(({ body }) => expect(body).toMatchObject({ rule: 'record-deactivated' }));
    });

    it('shows applicants active courses only', async () => {
      const id = idOf(
        await call('post', 'courses', registrar)
          .send({ departmentId: dom, code: 'BSBA', name: 'Bachelor of Science in Business' })
          .expect(201),
      );

      await call('get', `courses/${id}`, applicant).expect(200);
      await call('post', `courses/${id}/deactivate`, registrar).expect(200);
      await call('get', `courses/${id}`, applicant).expect(404);
      await call('get', `courses/${id}`, registrar).expect(200);
      await call('get', `courses?filter[departmentId]=${dom}`, applicant)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 0 } }));
      await call('get', `courses?filter[departmentId]=${dom}`, registrar)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 1 } }));
      await call('post', 'courses', applicant)
        .send({ departmentId: dom, code: 'X', name: 'Bachelor of X' })
        .expect(403);
    });

    it('soft deletes and restores; only an admin force deletes', async () => {
      const id = idOf(
        await call('post', 'courses', registrar)
          .send({ departmentId: dit, code: 'ACT', name: 'Associate in Computer Technology' })
          .expect(201),
      );

      await call('delete', `courses/${id}/force`, admin)
        .expect(409)
        .expect(({ body }) => expect(body).toMatchObject({ rule: 'record-not-deleted' }));
      await call('delete', `courses/${id}`, registrar).expect(200);
      await call('get', `courses/${id}`, registrar).expect(404);
      await call('post', `courses/${id}/restore`, registrar).expect(200);
      await call('delete', `courses/${id}`, registrar).expect(200);
      await call('delete', `courses/${id}/force`, registrar).expect(403);
      await call('delete', `courses/${id}/force`, admin).expect(200);
    });
  });

  describe('subjects', () => {
    it('computes units, and lists shared subjects under every department', async () => {
      const id = idOf(
        await call('post', 'subjects', registrar)
          .send({
            departmentId: dit,
            code: 'IT101',
            title: 'Programming 1',
            lectureUnits: 2,
            laboratoryUnits: 1,
          })
          .expect(201)
          .expect(({ body }) => expect(body).toMatchObject({ units: 3, countsTowardLoad: true })),
      );
      await call('post', 'subjects', registrar)
        .send({
          code: 'NSTP1',
          title: 'National Service Training Program 1',
          lectureUnits: 3,
          laboratoryUnits: 0,
          countsTowardLoad: false,
        })
        .expect(201)
        .expect(({ body }) => expect(body).toMatchObject({ departmentId: null }));

      await call('patch', `subjects/${id}`, registrar)
        .send({ laboratoryUnits: 1.5 })
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ units: 3.5 }));

      await call('get', `subjects?filter[departmentId]=${dom}`, teacher)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ data: [{ code: 'NSTP1' }] }));
      await call('get', `subjects?filter[departmentId]=${dit}`, teacher)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 2 } }));
      await call('get', 'subjects', applicant).expect(403);
      await call('post', `subjects/${id}/deactivate`, teacher).expect(403);
    });

    it('refuses bad units', async () => {
      const base = { code: 'BAD', title: 'Bad Units' };
      await call('post', 'subjects', registrar)
        .send({ ...base, lectureUnits: 0, laboratoryUnits: 0 })
        .expect(422);
      await call('post', 'subjects', registrar)
        .send({ ...base, lectureUnits: 1.25, laboratoryUnits: 0 })
        .expect(422);
      await call('post', 'subjects', registrar)
        .send({ ...base, lectureUnits: 100, laboratoryUnits: 0 })
        .expect(422);
    });

    it('runs the lifecycle', async () => {
      const id = idOf(
        await call('post', 'subjects', registrar)
          .send({ code: 'PE1', title: 'Physical Education 1', lectureUnits: 2, laboratoryUnits: 0 })
          .expect(201),
      );

      await call('post', `subjects/${id}/deactivate`, registrar)
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({ deactivatedAt: expect.any(String) as unknown }),
        );
      await call('post', `subjects/${id}/activate`, registrar).expect(200);
      await call('delete', `subjects/${id}`, registrar).expect(200);
      await call('post', `subjects/${id}/restore`, registrar).expect(200);
      await call('delete', `subjects/${id}`, registrar).expect(200);
      await call('delete', `subjects/${id}/force`, admin).expect(200);
    });
  });
});
