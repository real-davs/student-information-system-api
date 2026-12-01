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
import { seedCourse, seedSubject } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Curricula (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let registrar: string;
  let teacher: string;
  let applicant: string;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];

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

    registrar = await account('registrar@example.com', 'registrar');
    teacher = await account('teacher@example.com', 'teacher');
    applicant = await account('applicant@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  const newCurriculum = async (intakeSchoolYear = 2027) =>
    idOf(
      await call('post', 'curricula', registrar)
        .send({ courseId: await seedCourse(database), intakeSchoolYear })
        .expect(201),
    );
  const addSubject = async (curriculumId: string, yearLevel = 'first') =>
    idOf(
      await call('post', `curricula/${curriculumId}/subjects`, registrar)
        .send({
          subjectId: await seedSubject(database),
          yearLevel,
          term: 'first',
          category: 'major',
        })
        .expect(201),
    );

  it('lets the registrar manage curricula and the teacher read them', async () => {
    const id = await newCurriculum(2026);
    await addSubject(id);

    await call('get', 'curricula', teacher).expect(200);
    await call('get', `curricula/${id}`, teacher).expect(200);
    await call('get', `curricula/${id}/subjects`, teacher).expect(200);
    await call('get', 'curricula', applicant).expect(403);
    await call('patch', `curricula/${id}`, teacher).send({ intakeSchoolYear: 2030 }).expect(403);
    await call('post', `curricula/${id}/propose`, teacher).expect(403);
    await call('post', `curricula/${id}/subjects`, teacher)
      .send({
        subjectId: await seedSubject(database),
        yearLevel: 'first',
        term: 'first',
        category: 'major',
      })
      .expect(403);
    await call('get', 'curricula?include=curriculumSubjects', applicant).expect(403);
  });

  it('builds a curriculum, proposes, returns it to draft and publishes it', async () => {
    const id = await newCurriculum();
    await call('post', `curricula/${id}/propose`, registrar)
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-empty' }));

    const intro = await addSubject(id);
    const advanced = await addSubject(id, 'second');
    await call('post', `curricula/${id}/subjects/${advanced}/requisites`, registrar)
      .send({ requisiteId: intro, type: 'prerequisite' })
      .expect(201)
      .expect(({ body }) =>
        expect(body).toMatchObject({ requisites: [{ requisiteId: intro, type: 'prerequisite' }] }),
      );
    // A prerequisite cycle is invalid input.
    await call('post', `curricula/${id}/subjects/${intro}/requisites`, registrar)
      .send({ requisiteId: advanced, type: 'prerequisite' })
      .expect(422);
    await call('delete', `curricula/${id}/subjects/${intro}`, registrar)
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-subject-required' }));

    await call('get', `curricula/${id}`, registrar)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          status: 'draft',
          curriculumSubjects: [
            { id: intro },
            { id: advanced, requisites: [{ requisiteId: intro }] },
          ],
        }),
      );

    await call('post', `curricula/${id}/propose`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'proposed' }));
    await call('patch', `curricula/${id}/subjects/${intro}`, registrar)
      .send({ term: 'second' })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-not-draft' }));
    await call('post', `curricula/${id}/return-to-draft`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'draft', proposedBy: null }));
    await call('post', `curricula/${id}/propose`, registrar).expect(200);
    await call('post', `curricula/${id}/publish`, registrar)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'published' }));

    await call('patch', `curricula/${id}`, registrar)
      .send({ intakeSchoolYear: 2030 })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-locked' }));
    await call('delete', `curricula/${id}`, registrar)
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-locked' }));
    await call('post', `curricula/${id}/subjects`, registrar)
      .send({
        subjectId: await seedSubject(database),
        yearLevel: 'first',
        term: 'first',
        category: 'major',
      })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ rule: 'curriculum-locked' }));

    await call('get', 'curricula?filter[status]=published&include=course', registrar)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          data: [{ id, course: { id: expect.any(String) as unknown } }],
        }),
      );
  });

  it('deletes a draft and answers 404 for what is missing', async () => {
    const id = await newCurriculum(2029);
    const subject = await addSubject(id);

    await call(
      'delete',
      `curricula/${id}/subjects/${subject}/requisites/${subject}`,
      registrar,
    ).expect(404);
    await call('delete', `curricula/${id}`, registrar).expect(200);
    await call('get', `curricula/${id}`, registrar).expect(404);
    await call('get', `curricula/${id}/subjects`, registrar).expect(404);
    await call('get', `curricula/${id}/subjects/${subject}`, registrar).expect(404);
  });
});
