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

describe('Terms (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let applicant: string;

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
    applicant = await account('applicant@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (body: Record<string, unknown>) =>
    call('post', 'terms', registrar).send(body).expect(201);

  it('lets only the registrar manage terms', async () => {
    await call('get', 'terms', teacher).expect(403);
    await call('get', 'terms', applicant).expect(403);
    await call('post', 'terms', teacher)
      .send({ schoolYear: 2030, term: 'first', startsOn: '2030-08-01', endsOn: '2030-12-15' })
      .expect(403);
  });

  it('creates, lists, updates and deletes a term, with the midyear default', async () => {
    const id = idOf(
      await create({
        schoolYear: 2026,
        term: 'midyear',
        startsOn: '2027-06-01',
        endsOn: '2027-07-20',
      }),
    );

    await call('get', `terms/${id}`, registrar)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ term: 'midyear', defaultUnitLimit: 6, isCurrent: false }),
      );
    await call('get', 'terms?filter[schoolYear]=2026&filter[term]=midyear', registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 1 } }));
    await call('patch', `terms/${id}`, registrar)
      .send({ term: 'second' })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ term: 'second', defaultUnitLimit: null }));
    await call('delete', `terms/${id}`, registrar).expect(200);
    await call('get', `terms/${id}`, registrar).expect(404);
  });

  it('refuses invalid input', async () => {
    await call('post', 'terms', registrar)
      .send({ schoolYear: 2026, term: 'first', startsOn: '2026-12-18', endsOn: '2026-08-10' })
      .expect(422)
      .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: 'endsOn' }] }));
    await call('post', 'terms', registrar)
      .send({
        schoolYear: 1999,
        term: 'summer',
        startsOn: '2026-08-10',
        endsOn: '2026-12-18',
        defaultUnitLimit: 25,
      })
      .expect(422);
  });

  it('sets the current term and refuses to delete it', async () => {
    const first = idOf(
      await create({
        schoolYear: 2028,
        term: 'first',
        startsOn: '2028-08-14',
        endsOn: '2028-12-15',
      }),
    );
    const second = idOf(
      await create({
        schoolYear: 2028,
        term: 'second',
        startsOn: '2029-01-15',
        endsOn: '2029-05-18',
      }),
    );

    await call('post', `terms/${first}/current`, teacher).expect(403);
    await call('post', `terms/${first}/current`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ isCurrent: true }));
    await call('post', `terms/${second}/current`, registrar).expect(200);
    await call('get', 'terms?filter[isCurrent]=true', registrar)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ data: [{ id: second }], meta: { total: 1 } }),
      );

    await call('delete', `terms/${second}`, registrar)
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'term-is-current' }));
    await call('delete', `terms/${first}`, registrar).expect(200);
  });
});
