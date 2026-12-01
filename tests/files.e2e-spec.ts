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
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { seedCourse } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

const PDF = Buffer.from('%PDF-1.4\n%test\n');
const linkBody = z.object({ url: z.url() });

describe('Files (e2e)', () => {
  const password = 'correct horse battery';
  const storageRoot = mkdtempSync(join(tmpdir(), 'files-'));
  let app: NestExpressApplication;
  let courseId: string;

  beforeAll(async () => {
    vi.stubEnv('STORAGE_ROOT', storageRoot);
    const { database } = await createTestDatabase();
    courseId = await seedCourse(database);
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
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(storageRoot, { recursive: true, force: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** The uploaded files, without what the disk keeps next to them. */
  const storedFiles = () =>
    readdirSync(join(storageRoot, 'private'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.includes('.nest-storage'))
      .map((entry) => join(entry.parentPath, entry.name).slice(storageRoot.length + 9))
      .toSorted();

  const call = (method: 'get' | 'post' | 'delete', path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  const account = async (email: string) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);

    return { id, token: tokenBody(signedIn).token };
  };

  /** An applicant with a draft application and one uploaded document. */
  const applicantWithDocument = async (email: string) => {
    const user = await account(email);
    await call('post', 'applicants', user.token)
      .send({
        firstName: 'Maria',
        middleName: null,
        lastName: 'Dela Cruz',
        suffix: null,
        gender: 'female',
        birthDate: '2008-03-14',
        civilStatus: 'single',
        email,
        contactNumber: '09123456789',
      })
      .expect(201);
    const application = await call('post', 'applications', user.token)
      .send({ courseId, intakeSchoolYear: 2027, lastCompletedStep: 1 })
      .expect(201);
    const documents = `applications/${idOf(application)}/documents`;
    const document = await call('post', documents, user.token)
      .field('type', 'identification')
      .attach('file', PDF, 'birth certificate.pdf')
      .expect(201);

    return { ...user, document: `${documents}/${idOf(document)}` };
  };

  /** The link's path and query, for supertest, which needs the app's own server. */
  const pathOf = (url: string) => {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  };

  it('hands out a link that downloads the file, then stops working after 5 minutes', async () => {
    const maria = await applicantWithDocument('maria@example.com');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-29T08:00:00.000Z'));

    const link = await call('get', `${maria.document}/download`, maria.token).expect(200);
    const { url } = linkBody.parse(link.body);

    // Under the global prefix and the version, and never a storage path.
    expect(url).toMatch(/^http:\/\/localhost:3000\/api\/v1\/files\?/);
    expect(Object.keys(link.body as object)).toEqual(['url']);

    const file = await request(app.getHttpServer()).get(pathOf(url)).buffer(true).expect(200);
    expect(Buffer.from(file.body as Buffer).equals(PDF)).toBe(true);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toContain('birth certificate.pdf');

    // A tampered link fails like an expired one.
    await request(app.getHttpServer())
      .get(pathOf(url).replace(/key=[^&]+/, 'key=application-documents%2Fother.pdf'))
      .expect(403);

    vi.setSystemTime(new Date('2026-11-29T08:04:59.000Z'));
    await request(app.getHttpServer()).get(pathOf(url)).expect(200);
    vi.setSystemTime(new Date('2026-11-29T08:05:00.000Z'));
    await request(app.getHttpServer())
      .get(pathOf(url))
      .expect(403)
      .expect(({ body }) => expect(body).toHaveProperty('message', 'The signed URL has expired'));
  });

  it('checks who may see the document before handing out a link', async () => {
    const lea = await applicantWithDocument('lea@example.com');
    const other = await account('other@example.com');
    const registrar = await account('registrar@example.com');
    await app.get(UserRolesService).grant(registrar.id, 'registrar');

    await request(app.getHttpServer()).get(`/api/v1/${lea.document}/download`).expect(401);
    // Another applicant's document is hidden, as with every record.
    await call('get', `${lea.document}/download`, other.token).expect(404);
    await call('get', `${lea.document}/download`, registrar.token).expect(200);
    await request(app.getHttpServer()).get('/api/v1/files').expect(403);
  });

  it('keeps the file on a soft delete, and removes it on a force delete', async () => {
    const rita = await applicantWithDocument('rita@example.com');
    const before = storedFiles();
    expect(before.every((key) => key.startsWith('application-documents/'))).toBe(true);
    const { url } = linkBody.parse(
      (await call('get', `${rita.document}/download`, rita.token).expect(200)).body,
    );

    await call('delete', rita.document, rita.token).expect(200);
    expect(storedFiles()).toHaveLength(before.length);
    await request(app.getHttpServer()).get(pathOf(url)).expect(200);

    const admin = await account('admin@example.com');
    await app.get(UserRolesService).grant(admin.id, 'admin');
    await call('delete', `${rita.document}/force`, admin.token).expect(200);

    expect(storedFiles()).toHaveLength(before.length - 1);
    await request(app.getHttpServer()).get(pathOf(url)).expect(404);
  });
});
