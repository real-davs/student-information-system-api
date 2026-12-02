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
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { seedRequirement, seedStudent } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const missingId = '00000000-0000-4000-8000-000000000000';
const syncBody = z.array(z.looseObject({ id: z.string() }));

describe('Student requirements (e2e)', () => {
  const password = 'correct horse battery';
  const storageRoot = mkdtempSync(join(tmpdir(), 'requirements-'));
  let app: NestExpressApplication;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let registrar: string;
  let base: string;
  let otherBase: string;
  let rowId: string;

  const signIn = async (email: string, roles: RoleEnum[]) => {
    await app.get(UsersRepository).create({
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
    return tokenBody(signedIn).token;
  };

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token: string = registrar,
  ) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);

  /** The uploaded files, without what the disk keeps next to them. */
  const storedFiles = () =>
    readdirSync(join(storageRoot, 'private'), { recursive: true, withFileTypes: true }).filter(
      (entry) => entry.isFile() && !entry.parentPath.includes('.nest-storage'),
    );

  beforeAll(async () => {
    vi.stubEnv('STORAGE_ROOT', storageRoot);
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

    registrar = await signIn('registrar@example.com', ['registrar']);
    base = `students/${(await seedStudent(database)).id}/requirements`;
    otherBase = `students/${(await seedStudent(database)).id}/requirements`;
    await seedRequirement(database, 'FORM_137');

    const synced = await call('post', `${base}/sync`).expect(200);
    rowId = syncBody.parse(synced.body)[0]?.id ?? '';
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(storageRoot, { recursive: true, force: true });
  });

  it('adds a missing row as pending', async () => {
    const student = `students/${(await seedStudent(database)).id}/requirements`;
    const synced = await call('post', `${student}/sync`).expect(200);
    expect(synced.body).toMatchObject([
      {
        status: 'pending',
        requirement: { code: 'FORM_137' },
        latestUpload: null,
        latestReview: null,
      },
    ]);
  });

  it('syncs, uploads, downloads and reviews', async () => {
    const again = await call('post', `${base}/sync`).expect(200);
    expect(again.body).toEqual([]);

    const upload = await call('post', `${base}/${rowId}/uploads`)
      .attach('file', PDF, 'form 137.pdf')
      .expect(201);
    expect(upload.body).toMatchObject({
      studentRequirementId: rowId,
      originalName: 'form 137.pdf',
      mimeType: 'application/pdf',
    });
    expect(upload.body).not.toHaveProperty('path');

    const download = `${rowId}/uploads/${idOf(upload)}/download`;
    const link = await call('get', `${base}/${download}`).expect(200);
    expect(Object.keys(link.body as object)).toEqual(['url']);
    const url = new URL(z.object({ url: z.string() }).parse(link.body).url);
    const file = await request(app.getHttpServer())
      .get(url.pathname + url.search)
      .buffer(true)
      .expect(200);
    expect(Buffer.from(file.body as Buffer).equals(PDF)).toBe(true);
    await call('get', `${otherBase}/${download}`).expect(404);

    await call('post', `${base}/${rowId}/reviews`)
      .send({ decision: 'rejected', remarks: 'Blurry' })
      .expect(201);
    const list = await call('get', `${base}?filter[status]=rejected`).expect(200);
    expect(list.body).toMatchObject({
      data: [
        {
          id: rowId,
          latestUpload: upload.body as object,
          latestReview: { decision: 'rejected', remarks: 'Blurry' },
        },
      ],
      meta: { total: 1 },
    });
  });

  it('refuses an invalid review or file', async () => {
    await call('post', `${base}/${rowId}/reviews`).send({ decision: 'waived' }).expect(422);
    await call('get', `${base}?filter[status]=lost`).expect(422);
    await call('post', `${base}/${rowId}/uploads`).expect(400);
    await call('post', `${base}/${rowId}/uploads`)
      .attach('file', Buffer.from('<svg/>'), 'form.pdf')
      .expect(415);
  });

  it("is a 404 for a missing student or another student's row, and keeps no file", async () => {
    const before = storedFiles().length;

    await call('get', `students/${missingId}/requirements`).expect(404);
    await call('post', `students/${missingId}/requirements/sync`).expect(404);
    await call('post', `${otherBase}/${rowId}/reviews`).send({ decision: 'approved' }).expect(404);
    await call('post', `${otherBase}/${rowId}/uploads`).attach('file', PDF, 'form.pdf').expect(404);

    expect(storedFiles()).toHaveLength(before);
  });

  it('has no route that changes or deletes an upload or review', async () => {
    for (const method of ['patch', 'delete'] as const) {
      await call(method, `${base}/${rowId}`).expect(404);
      await call(method, `${base}/${rowId}/uploads/${missingId}`).expect(404);
      await call(method, `${base}/${rowId}/reviews/${missingId}`).expect(404);
    }
  });

  it.each(['admin', 'teacher', 'student', 'applicant'] as const)(
    'refuses the %s role',
    async (role) => {
      const token = await signIn(`${role}@example.com`, [role]);

      await call('get', base, token).expect(403);
      await call('post', `${base}/sync`, token).expect(403);
      await call('post', `${base}/${rowId}/uploads`, token)
        .attach('file', PDF, 'form.pdf')
        .expect(403);
      await call('get', `${base}/${rowId}/uploads/${missingId}/download`, token).expect(403);
      await call('post', `${base}/${rowId}/reviews`, token)
        .send({ decision: 'approved' })
        .expect(403);
    },
  );
});
