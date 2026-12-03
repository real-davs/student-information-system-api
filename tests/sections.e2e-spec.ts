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
import { seedSubject, seedTeacher, seedTerm } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Sections (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let admin: string;
  let termId: string;
  let subjectId: string;
  let teacherId: string;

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
    termId = await seedTerm(database);
    subjectId = await seedSubject(database);
    teacherId = (await seedTeacher(database)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const meeting = { dayOfWeek: 'monday', startsAt: '08:00', endsAt: '09:30', room: '101' };
  const body = (overrides: Record<string, unknown> = {}) => ({
    termId,
    subjectId,
    code: 'A',
    capacity: 40,
    schedules: [meeting],
    ...overrides,
  });

  it('creates, reads, updates, assigns, deletes, restores and force deletes', async () => {
    const created = await call('post', 'sections', registrar).send(body()).expect(201);
    const id = idOf(created);
    expect(created.body).toMatchObject({ teacherId: null, schedules: [meeting] });

    await call('get', `sections/${id}?include=term,subject,teacher`, registrar)
      .expect(200)
      .expect(({ body: section }) =>
        expect(section).toMatchObject({ term: { id: termId }, subject: { id: subjectId } }),
      );
    await call('get', 'sections?include=teacher&filter[code]=a', registrar)
      .expect(200)
      .expect(({ body: page }) =>
        expect(page).toMatchObject({ data: [{ id }], meta: { total: 1 } }),
      );
    await call('get', `sections/${id}?include=enrollments`, registrar).expect(422);

    // The term, subject and teacher aren't an update's to change.
    await call('patch', `sections/${id}`, registrar)
      .send({ capacity: 35, termId: id, subjectId: id, teacherId })
      .expect(200)
      .expect(({ body: section }) =>
        expect(section).toMatchObject({ capacity: 35, termId, subjectId, teacherId: null }),
      );

    await call('post', `sections/${id}/assign-teacher`, registrar).send({}).expect(422);
    await call('post', `sections/${id}/assign-teacher`, registrar)
      .send({ teacherId })
      .expect(200)
      .expect(({ body: section }) => expect(section).toMatchObject({ teacherId }));
    await call('post', `sections/${id}/assign-teacher`, registrar)
      .send({ teacherId: null })
      .expect(200);

    await call('delete', `sections/${id}`, registrar).expect(200);
    await call('get', `sections/${id}`, registrar).expect(404);
    await call('post', 'sections', registrar).send(body()).expect(409);
    await call('post', `sections/${id}/restore`, registrar).expect(200);
    await call('delete', `sections/${id}/force`, admin)
      .expect(409)
      .expect(({ body: error }) => expect(error).toMatchObject({ rule: 'record-not-deleted' }));
    await call('delete', `sections/${id}`, registrar).expect(200);
    await call('delete', `sections/${id}/force`, registrar).expect(403);
    await call('delete', `sections/${id}/force`, admin).expect(200);
  });

  it('refuses other roles', async () => {
    const path = 'sections/00000000-0000-4000-8000-000000000000';
    for (const token of [teacher, admin]) {
      await call('get', 'sections', token).expect(403);
      await call('get', path, token).expect(403);
      await call('post', 'sections', token).send(body()).expect(403);
      await call('patch', path, token).send({ capacity: 1 }).expect(403);
      await call('delete', path, token).expect(403);
      await call('post', `${path}/restore`, token).expect(403);
      await call('post', `${path}/assign-teacher`, token).send({ teacherId: null }).expect(403);
    }
    await call('get', path, registrar).expect(404);
  });

  it.each([
    ['capacity', { capacity: 0 }],
    ['capacity', { capacity: 32768 }],
    ['capacity', { capacity: undefined }],
    ['code', { code: 'ABCDEFGHIJK' }],
    ['schedules', { schedules: [] }],
    ['schedules', { schedules: Array.from({ length: 21 }, () => meeting) }],
    ['schedules.0.endsAt', { schedules: [{ ...meeting, endsAt: '08:00' }] }],
    ['schedules.0.startsAt', { schedules: [{ ...meeting, startsAt: '8:00' }] }],
    ['schedules.0.startsAt', { schedules: [{ ...meeting, startsAt: '08:00:00' }] }],
    ['schedules.0.dayOfWeek', { schedules: [{ ...meeting, dayOfWeek: 'Monday' }] }],
    ['schedules.0.room', { schedules: [{ ...meeting, room: 'x'.repeat(51) }] }],
  ])('refuses an invalid %s', async (path, overrides) => {
    await call('post', 'sections', registrar)
      .send(body({ code: 'Z', ...overrides }))
      .expect(422)
      .expect(({ body: error }) => expect(error).toMatchObject({ errors: [{ path }] }));
  });
});
