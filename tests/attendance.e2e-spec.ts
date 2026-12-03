import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { terms } from '../src/database/schemas/catalog/term.js';
import { sections } from '../src/database/schemas/sections/section.js';
import { today } from '../src/lib/calendar.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { seedEnrollment, seedSection, seedStudent, seedTeacher, seedTerm } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Attendance (e2e)', () => {
  const password = 'correct horse battery';
  const missing = '00000000-0000-4000-8000-000000000000';
  /** `days` from now, in the tests' time zone. */
  const dateIn = (days: number) =>
    today(
      app.get(ConfigService).getOrThrow<string>('app.timezone'),
      new Date(Date.now() + days * 86_400_000),
    );
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let otherTeacher: string;
  let student: string;
  let admin: string;
  let sectionId: string;
  let untaughtId: string;
  let first: string;
  let second: string;
  let date: string;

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

  const call = (method: 'get' | 'put', path: string, token: string) =>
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
    student = (await account('student@example.com', 'student')).token;
    const teacherAccount = await account('teacher@example.com', 'teacher');
    teacher = teacherAccount.token;
    const otherAccount = await account('other@example.com', 'teacher');
    otherTeacher = otherAccount.token;
    await seedTeacher(database, { userId: otherAccount.id });

    const termId = await seedTerm(database);
    await database
      .update(terms)
      .set({ startsOn: dateIn(-30), endsOn: dateIn(30) })
      .where(eq(terms.id, termId));
    date = dateIn(-7);
    sectionId = await seedSection(database, termId);
    untaughtId = await seedSection(database, termId);
    const { id: teacherId } = await seedTeacher(database, { userId: teacherAccount.id });
    await database.update(sections).set({ teacherId }).where(eq(sections.id, sectionId));
    first = await seedEnrollment(database, (await seedStudent(database)).id, sectionId);
    second = await seedEnrollment(database, (await seedStudent(database)).id, sectionId);
  });

  afterAll(async () => {
    await app.close();
  });

  const path = (id = sectionId, on = date) => `sections/${id}/attendance/${on}`;
  const summary = (id = sectionId) => `sections/${id}/attendance`;
  const save = (records: unknown, token = teacher, id = sectionId, on = date) =>
    call('put', path(id, on), token).send({ records });
  const everyone = () => [
    { enrollmentId: first, status: 'present' },
    { enrollmentId: second, status: 'late', remarks: ' Traffic ' },
  ];

  it("refuses other teachers' sections, and sections with no teacher", async () => {
    for (const [token, id] of [
      [otherTeacher, sectionId],
      [teacher, untaughtId],
    ] as const) {
      await call('get', summary(id), token).expect(403);
      await call('get', path(id), token).expect(403);
      await save(everyone(), token, id).expect(403);
    }
  });

  it('lets the registrar only read, and others nothing', async () => {
    await call('get', summary(), registrar).expect(200);
    await call('get', path(), registrar).expect(200);
    await save(everyone(), registrar).expect(403);
    for (const token of [student, admin]) {
      await call('get', summary(), token).expect(403);
      await call('get', path(), token).expect(403);
      await save(everyone(), token).expect(403);
    }
  });

  it('answers 404 for a missing section or an impossible date', async () => {
    await call('get', summary(missing), registrar).expect(404);
    await call('get', path(missing), registrar).expect(404);
    await save(everyone(), teacher, missing).expect(404);
    for (const on of ['2026-02-30', '0000-01-01', '2026-2-3', 'today']) {
      await call('get', path(sectionId, on), teacher).expect(404);
      await save(everyone(), teacher, sectionId, on).expect(404);
    }
  });

  it('refuses to record a future date or one outside the term, but reads it', async () => {
    for (const days of [2, 40, -40]) {
      await save(everyone(), teacher, sectionId, dateIn(days))
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: 'date' }] }));
      await call('get', path(sectionId, dateIn(days)), teacher)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ taken: false }));
    }
  });

  it('refuses invalid rows', async () => {
    const enrollmentId = first;
    for (const [sent, field] of [
      [[], 'records'],
      [[{ enrollmentId }], 'records.0.status'],
      [[{ enrollmentId, status: 'sleeping' }], 'records.0.status'],
      [[{ enrollmentId, status: 'late', remarks: 'x'.repeat(256) }], 'records.0.remarks'],
      [[{ enrollmentId: 'x', status: 'late' }], 'records.0.enrollmentId'],
      [[{ enrollmentId: missing, status: 'late' }], 'records.0.enrollmentId'],
      [[everyone()[0], everyone()[0]], 'records.1.enrollmentId'],
    ] as const) {
      await save(sent)
        .expect(422)
        .expect(({ body }) => expect(body).toMatchObject({ errors: [{ path: field }] }));
    }
  });

  it('takes the whole roster first, then corrections, and shows both reads', async () => {
    await save([everyone()[0]])
      .expect(409)
      .expect(({ body }) =>
        expect(body).toMatchObject({ rule: 'attendance-incomplete', missing: [second] }),
      );
    await save(everyone()).expect(200);
    await call('get', path(), registrar)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ sectionId, date, taken: true });
        expect((body as { rows: unknown[] }).rows).toContainEqual(
          expect.objectContaining({ enrollmentId: second, status: 'late', remarks: 'Traffic' }),
        );
      });

    await save([{ enrollmentId: second, status: 'excused', remarks: ' ' }]).expect(200);
    await call('get', summary(), teacher)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ sectionId, dates: [date] });
        expect((body as { rows: unknown[] }).rows).toContainEqual(
          expect.objectContaining({
            enrollmentId: second,
            present: 0,
            absent: 0,
            late: 0,
            excused: 1,
          }),
        );
      });
  });
});
