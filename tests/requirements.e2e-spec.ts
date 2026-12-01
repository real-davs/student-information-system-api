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

describe('Requirements (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let admin: string;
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
    admin = await account('admin@example.com', 'admin');
    applicant = await account('applicant@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets the registrar manage the catalog', async () => {
    const id = idOf(
      await call('post', 'requirements', registrar)
        .send({ code: 'BIRTH_CERT', name: 'PSA birth certificate' })
        .expect(201),
    );
    await call('post', 'requirements', registrar)
      .send({ code: 'BIRTH_CERT', name: 'Again' })
      .expect(409);
    await call('post', 'requirements', registrar)
      .send({ code: 'X'.repeat(31), name: 'Too long' })
      .expect(422);

    const updated = await call('patch', `requirements/${id}`, registrar)
      .send({ description: 'Issued by the PSA', isRequired: false })
      .expect(200);
    expect(updated.body).toMatchObject({ description: 'Issued by the PSA', isRequired: false });

    const listed = await call('get', 'requirements?filter[isRequired]=false', registrar).expect(
      200,
    );
    expect((listed.body as { data: { id: string }[] }).data.map((item) => item.id)).toEqual([id]);

    await call('post', `requirements/${id}/deactivate`, registrar).expect(200);
    await call('post', `requirements/${id}/activate`, registrar).expect(200);
    await call('delete', `requirements/${id}`, registrar).expect(200);
    await call('get', `requirements/${id}`, registrar).expect(404);
    await call('post', `requirements/${id}/restore`, registrar).expect(200);
    await call('delete', `requirements/${id}`, registrar).expect(200);
    await call('delete', `requirements/${id}/force`, registrar).expect(403);
    await call('delete', `requirements/${id}/force`, admin).expect(200);
  });

  it('keeps everyone else out', async () => {
    await call('get', 'requirements', teacher).expect(403);
    await call('get', 'requirements', applicant).expect(403);
    await call('post', 'requirements', teacher)
      .send({ code: 'MEDICAL', name: 'Medical record' })
      .expect(403);
  });
});
