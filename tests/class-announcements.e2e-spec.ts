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

describe('Class announcements (e2e)', () => {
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
  let outsider: string;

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
    const studentAccount = await account('student@example.com', 'student');
    student = studentAccount.token;
    outsider = (await account('outsider@example.com', 'student')).token;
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
    const { id: studentId } = await seedStudent(database);
    await database
      .update(students)
      .set({ userId: studentAccount.id })
      .where(eq(students.id, studentId));
    await seedEnrollment(database, studentId, sectionId);
  });

  afterAll(async () => {
    await app.close();
  });

  const path = (id = sectionId, rest = '') => `sections/${id}/announcements${rest}`;
  const feed = 'students/me/announcements';
  const content = { title: 'Quiz', body: 'Friday.' };
  const publish = (extra: Record<string, unknown> = {}) =>
    call('post', path(), teacher)
      .send({ ...content, publishedAt: new Date().toISOString(), ...extra })
      .expect(201);

  it("refuses everyone but the section's teacher to write", async () => {
    const id = idOf(await publish());
    for (const token of [otherTeacher, student, outsider, registrar, admin]) {
      await call('post', path(), token).send(content).expect(403);
      await call('patch', path(sectionId, `/${id}`), token)
        .send(content)
        .expect(403);
      await call('delete', path(sectionId, `/${id}`), token).expect(403);
      await call('post', path(sectionId, `/${id}/restore`), token).expect(403);
    }
    await call('post', path(untaughtId), teacher).send(content).expect(403);
  });

  it('lets only the teacher and enrolled students read', async () => {
    const id = idOf(await publish());
    for (const [token, status] of [
      [teacher, 200],
      [student, 200],
      [otherTeacher, 403],
      [outsider, 403],
      [registrar, 403],
      [admin, 403],
    ] as const) {
      await call('get', path(), token).expect(status);
      await call('get', path(sectionId, `/${id}`), token).expect(status);
    }
  });

  it('answers 404 for a missing section or announcement', async () => {
    await call('get', path(missing), student).expect(404);
    await call('post', path(missing), teacher).send(content).expect(404);
    for (const token of [teacher, student]) {
      await call('get', path(sectionId, `/${missing}`), token).expect(404);
    }
    await call('patch', path(sectionId, `/${missing}`), teacher)
      .send(content)
      .expect(404);
    await call('delete', path(sectionId, `/${missing}`), teacher).expect(404);
    await call('post', path(sectionId, `/${missing}/restore`), teacher).expect(404);
  });

  it('refuses invalid input', async () => {
    for (const [sent, field] of [
      [{ ...content, title: ' ' }, 'title'],
      [{ ...content, title: 'x'.repeat(201) }, 'title'],
      [{ title: 'Quiz' }, 'body'],
      [{ ...content, body: 'x'.repeat(10_001) }, 'body'],
      [{ ...content, publishedAt: 'tomorrow' }, 'publishedAt'],
      [{ ...content, publishedAt: '2030-01-01T00:00:00+08:00' }, 'publishedAt'],
    ] as const) {
      await call('post', path(), teacher)
        .send(sent)
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: field }] }));
    }
    await call('get', path() + '?filter[trashed]=with', student).expect(422);
    await call('get', `${feed}?filter[sectionId]=x`, student).expect(422);
  });

  it('drafts, schedules, publishes, deletes and restores', async () => {
    const id = idOf(await call('post', path(), teacher).send(content).expect(201));
    const one = path(sectionId, `/${id}`);
    const change = (publishedAt: string | null, status: string) =>
      call('patch', one, teacher)
        .send({ publishedAt })
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ ...content, status }));

    await call('get', one, student).expect(404);
    await change('2999-01-01T00:00:00Z', 'scheduled');
    await call('get', one, student).expect(404);

    const before = Date.now();
    await change('2000-01-01T00:00:00Z', 'published').expect(({ body }) =>
      expect(Date.parse((body as { publishedAt: string }).publishedAt)).toBeGreaterThanOrEqual(
        before,
      ),
    );
    await call('get', one, student).expect(200);

    await call('delete', one, teacher).expect(200);
    await call('get', one, student).expect(404);
    await call('get', one, teacher).expect(200);
    await call('get', path() + '?filter[trashed]=only', teacher)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ data: [{ id }] }));
    await call('delete', one, teacher).expect(404);
    await call('post', `${one}/restore`, teacher).expect(200);
    await call('get', one, student).expect(200);

    await change(null, 'draft');
    await call('get', one, student).expect(404);
  });

  it('feeds a student their own sections only', async () => {
    const id = idOf(await publish({ title: 'Feed' }));
    await call('get', `${feed}?filter[sectionId]=${sectionId}`, student)
      .expect(200)
      .expect(({ body }) =>
        expect((body as { data: unknown[] }).data[0]).toMatchObject({
          id,
          status: 'published',
          section: { id: sectionId, subject: { code: expect.any(String) as unknown } },
        }),
      );
    await call('get', feed, outsider)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ data: [], meta: { total: 0 } }));
    for (const token of [teacher, registrar, admin]) await call('get', feed, token).expect(403);
  });
});
