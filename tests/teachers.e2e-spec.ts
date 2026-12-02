import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { VerifyEmailMail } from '../src/auth/email-verification/email-verification.mailer.js';
import { WelcomeMail } from '../src/auth/password-reset/password-reset.mailer.js';
import { defined } from '../src/lib/utils.js';
import { AccountDeactivatedMail } from '../src/users/account-status/account-status.mailer.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { seedDepartment, seedTeacher } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Teachers (e2e)', () => {
  const password = 'correct horse battery';
  const mailbox = new InMemoryMailTransport();
  let app: NestExpressApplication;
  let registrar: string;
  let registrarId: string;
  let admin: string;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];

  const account = async (email: string, held: RoleEnum) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles: [held],
    });
    return {
      id,
      token: await signIn(email)
        .expect(200)
        .then((res) => tokenBody(res).token),
    };
  };

  const signIn = (email: string) =>
    request(app.getHttpServer()).post('/api/v1/auth/sign-in').send({ email, password });

  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();

    ({ id: registrarId, token: registrar } = await account('registrar@example.com', 'registrar'));
    ({ token: admin } = await account('admin@example.com', 'admin'));
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a teacher who sets a password, signs in and reads their own record', async () => {
    const departmentId = await seedDepartment(database);
    const email = 'juan@example.com';

    const created = await call('post', 'teachers', registrar)
      .send({
        firstName: 'Juan',
        lastName: 'Dela Cruz',
        email,
        departmentId,
        employeeNumber: 'EMP-001',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Juan Dela Cruz',
      email,
      position: null,
      deactivatedAt: null,
    });
    const id = idOf(created);

    // The welcome link sets the password.
    const welcome = await vi.waitFor(() => mailbox.assertSent({ to: email, mail: WelcomeMail }));
    const token = defined(welcome.link('/reset-password').searchParams.get('token'));
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({ token, password })
      .expect(200);
    const teacher = tokenBody(await signIn(email).expect(200)).token;

    const own = await call('get', 'teachers/me', teacher).expect(200);
    expect(own.body).toMatchObject({ id, employeeNumber: 'EMP-001' });
    await call('get', 'teachers', teacher).expect(403);
    await call('get', `teachers/${id}`, teacher).expect(403);
    await call('get', 'teachers/me', registrar).expect(403);

    // A deactivated teacher can't sign in.
    await call('post', `teachers/${id}/deactivate`, registrar).expect(200);
    await call('get', 'teachers/me', teacher).expect(401);
    await signIn(email).expect(403);
    await call('post', `teachers/${id}/activate`, registrar).expect(200);
    await signIn(email).expect(200);

    // A new address is unverified: it ends the teacher's sessions and gets a fresh link.
    const session = tokenBody(await signIn(email).expect(200)).token;
    const moved = 'juan.delacruz@example.com';
    mailbox.clear();
    const changed = await call('patch', `teachers/${id}`, registrar)
      .send({ email: moved })
      .expect(200);
    expect(changed.body).toMatchObject({ email: moved });
    await call('get', 'teachers/me', session).expect(401);
    await vi.waitFor(() => mailbox.assertSent({ to: moved, mail: VerifyEmailMail }));
  });

  it('refuses a missing or deactivated department, and department-head', async () => {
    const departmentId = await seedDepartment(database);
    const body = {
      firstName: 'Maria',
      lastName: 'Santos',
      email: 'maria@example.com',
      departmentId,
      employeeNumber: 'EMP-002',
    };

    await call('post', 'teachers', registrar)
      .send({ ...body, departmentId: undefined })
      .expect(422);
    const headFirst = await call('post', 'teachers', registrar)
      .send({ ...body, position: 'department-head' })
      .expect(409);
    expect(headFirst.body).toMatchObject({ rule: 'use-assign-head' });

    const id = idOf(await call('post', 'teachers', registrar).send(body).expect(201));
    const headLater = await call('patch', `teachers/${id}`, registrar)
      .send({ position: 'department-head' })
      .expect(409);
    expect(headLater.body).toMatchObject({ rule: 'use-assign-head' });

    await call('post', `departments/${departmentId}/deactivate`, registrar).expect(200);
    const refused = await call('post', 'teachers', registrar)
      .send({ ...body, email: 'other@example.com', employeeNumber: 'EMP-003' })
      .expect(409);
    expect(refused.body).toMatchObject({ rule: 'record-deactivated' });
  });

  it('soft deletes, restores and force deletes, never on yourself', async () => {
    // A teacher record of the registrar's own account.
    const own = await seedTeacher(database, { userId: registrarId });
    const { id, userId } = await seedTeacher(database);
    const self = await call('delete', `teachers/${own.id}`, registrar).expect(409);
    expect(self.body).toMatchObject({ rule: 'cannot-deactivate-self' });
    await call('post', `teachers/${own.id}/deactivate`, registrar).expect(409);

    mailbox.clear();
    await call('delete', `teachers/${id}`, registrar).expect(200);
    await call('get', `teachers/${id}`, registrar).expect(404);
    await vi.waitFor(() => mailbox.assertSent({ mail: AccountDeactivatedMail }));
    expect(await app.get(UsersRepository).findById(userId)).toMatchObject({
      deactivatedAt: expect.any(String) as unknown,
    });

    await call('delete', `teachers/${id}/force`, registrar).expect(403);
    const restored = await call('post', `teachers/${id}/restore`, registrar).expect(200);
    expect(restored.body).toMatchObject({ deletedAt: null });
    await call('delete', `teachers/${id}`, registrar).expect(200);
    await call('delete', `teachers/${id}/force`, admin).expect(200);
  });

  it('assigns the head and shows the tree', async () => {
    const departmentId = await seedDepartment(database);
    const head = await seedTeacher(database, { departmentId });
    const outsider = await seedTeacher(database);

    const refused = await call('post', `departments/${departmentId}/assign-head`, registrar)
      .send({ headUserId: outsider.userId })
      .expect(409);
    expect(refused.body).toMatchObject({ rule: 'head-not-in-department' });

    const assigned = await call('post', `departments/${departmentId}/assign-head`, registrar)
      .send({ headUserId: head.userId })
      .expect(200);
    expect(assigned.body).toMatchObject({ headUserId: head.userId, head: { id: head.userId } });
    await call('post', `departments/${departmentId}/assign-head`, admin)
      .send({ headUserId: head.userId })
      .expect(403);

    const tree = await call('get', 'departments/tree', registrar).expect(200);
    expect(tree.body).toContainEqual(
      expect.objectContaining({
        id: departmentId,
        groups: [
          {
            position: 'department-head',
            teachers: [expect.objectContaining({ id: head.id })],
          },
        ],
      }),
    );
  });
});
