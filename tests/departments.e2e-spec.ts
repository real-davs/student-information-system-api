import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import z from 'zod';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { errorResponse } from '../src/openapi/responses.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { createTestDatabase } from './helpers/test-database.js';

// The smallest files whose bytes say what they are.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const linkBody = z.object({ url: z.url() });

describe('Departments (e2e)', () => {
  const password = 'correct horse battery';
  const storageRoot = mkdtempSync(join(tmpdir(), 'departments-'));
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

  beforeAll(async () => {
    vi.stubEnv('STORAGE_ROOT', storageRoot);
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
    vi.unstubAllEnvs();
    rmSync(storageRoot, { recursive: true, force: true });
  });

  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  const logos = () =>
    readdirSync(join(storageRoot, 'private'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.parentPath.endsWith('department-logos'))
      .map((entry) => entry.name)
      .toSorted();

  const create = async (code: string, name: string) =>
    idOf(await call('post', 'departments', registrar).send({ code, name }).expect(201));

  it('lets the registrar manage departments and teachers read them', async () => {
    const id = await create('DIT', 'Department of Information Technology');

    await call('patch', `departments/${id}`, registrar)
      .send({ officeLocation: 'Room 101' })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ officeLocation: 'Room 101' }));
    await call('get', `departments/${id}`, teacher)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'DIT', hasLogo: false, head: null }),
      );
    await call('get', 'departments?filter[code]=DIT', teacher)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ meta: { total: 1 } }));

    await call('post', 'departments', teacher)
      .send({ code: 'X', name: 'Department of X' })
      .expect(403);
    await call('get', 'departments', applicant).expect(403);
    await call('post', `departments/${id}/deactivate`, teacher).expect(403);
    // Only those who may restore see deleted departments.
    await call('get', 'departments?filter[trashed]=with', teacher).expect(422);
  });

  it('refuses an abbreviation as the name, and a duplicate code', async () => {
    await call('post', 'departments', registrar)
      .send({ code: 'DOM', name: 'DOM' })
      .expect(422)
      .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: 'name' }] }));
    await call('post', 'departments', registrar)
      .send({ code: 'D'.repeat(21), name: 'Department of Long Codes' })
      .expect(422);

    await create('DOM', 'Department of Management');
    await call('post', 'departments', registrar)
      .send({ code: 'DOM', name: 'Department of Something Else' })
      .expect(409);
  });

  it('soft deletes and restores; only an admin force deletes, once deleted', async () => {
    const id = await create('TED', 'Teacher Education Department');

    await call('delete', `departments/${id}/force`, admin)
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'record-not-deleted' }));
    await call('delete', `departments/${id}`, registrar).expect(200);
    await call('get', `departments/${id}`, registrar).expect(404);
    await call('post', `departments/${id}/restore`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ deletedAt: null }));

    await call('delete', `departments/${id}`, registrar).expect(200);
    await call('delete', `departments/${id}/force`, registrar).expect(403);
    await call('delete', `departments/${id}/force`, admin).expect(200);
    await call('post', `departments/${id}/restore`, registrar).expect(404);
  });

  it('answers errors with the documented body', async () => {
    const id = await create('ERR', 'Department of Errors');
    const isError = ({ body }: { body: unknown }) => errorResponse.strict().parse(body);

    await request(app.getHttpServer()).get('/api/v1/departments').expect(401).expect(isError);
    await call('get', 'departments', applicant).expect(403).expect(isError);
    await call('get', 'departments/00000000-0000-4000-8000-000000000000', registrar)
      .expect(404)
      .expect(isError);
    await call('post', 'departments', registrar)
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400)
      .expect(isError);
    await call('post', 'departments', registrar)
      .send({ code: 'ERR', name: 'Department of Duplicates' })
      .expect(409)
      .expect(isError);
    await call('post', `departments/${id}/logo`, registrar).expect(400).expect(isError);
    await call('post', `departments/${id}/logo`, registrar)
      .attach('file', SVG, 'logo.svg')
      .expect(415)
      .expect(isError);
    await call('post', `departments/${id}/logo`, registrar)
      .attach('file', Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]), 'logo.png')
      .expect(413)
      .expect(isError);
  });

  it('deactivates and activates', async () => {
    const id = await create('DAS', 'Department of Arts and Sciences');

    await call('post', `departments/${id}/deactivate`, registrar)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ deactivatedAt: expect.any(String) as unknown }),
      );
    await call('get', 'departments?filter[status]=deactivated', registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ data: [{ id }] }));
    await call('post', `departments/${id}/activate`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ deactivatedAt: null }));
  });

  it('replaces the logo, removing the old file, and refuses SVG', async () => {
    const id = await create('LOG', 'Department of Logos');
    const before = logos();

    await call('get', `departments/${id}/logo`, teacher).expect(404);
    await call('post', `departments/${id}/logo`, registrar)
      .attach('file', SVG, 'logo.svg')
      .expect(415);
    await call('post', `departments/${id}/logo`, teacher)
      .attach('file', PNG, 'logo.png')
      .expect(403);
    expect(logos()).toEqual(before);

    await call('post', `departments/${id}/logo`, registrar)
      .attach('file', PNG, 'first.png')
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ hasLogo: true }));
    const first = logos().filter((name) => !before.includes(name));
    expect(first).toHaveLength(1);

    await call('post', `departments/${id}/logo`, registrar)
      .attach('file', PNG, 'second.png')
      .expect(200);
    const second = logos().filter((name) => !before.includes(name));
    expect(second).toHaveLength(1);
    expect(second).not.toEqual(first);

    const link = await call('get', `departments/${id}/logo`, teacher).expect(200);
    const url = new URL(linkBody.parse(link.body).url);
    await request(app.getHttpServer())
      .get(`${url.pathname}${url.search}`)
      .expect(200)
      .expect('content-type', 'image/png');

    // The logo goes with the department.
    await call('delete', `departments/${id}`, registrar).expect(200);
    await call('delete', `departments/${id}/force`, admin).expect(200);
    expect(logos()).toEqual(before);
  });

  it('removes the upload when the department is missing', async () => {
    const before = logos();

    await call('post', 'departments/00000000-0000-4000-8000-000000000000/logo', registrar)
      .attach('file', PNG, 'logo.png')
      .expect(404);
    expect(logos()).toEqual(before);
  });
});
