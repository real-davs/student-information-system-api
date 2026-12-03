import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  ApplicationAdmittedMail,
  ApplicationRejectedMail,
  ApplicationWaitlistedMail,
} from '../src/applications/application-status/application-status.mailer.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import {
  seedApplicant,
  seedApplication,
  seedCourse,
  seedCurriculum,
  seedDocuments,
} from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Decisions (e2e)', () => {
  const password = 'correct horse battery';
  const mailbox = new InMemoryMailTransport();
  let app: NestExpressApplication;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let registrar: { id: string; token: string };
  let maria: { id: string; token: string };
  let courseId: string;
  let applicationId: string;
  let path: string;

  const account = async (email: string, roles: RoleEnum[]) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles,
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return { id, token: tokenBody(signedIn).token };
  };

  const call = (method: 'get' | 'post' | 'patch', route: string, token: string) => {
    const agent = request(app.getHttpServer());

    return agent[method](`/api/v1/${route}`).set('Authorization', `Bearer ${token}`);
  };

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

    registrar = await account('registrar@example.com', ['registrar']);
    maria = await account('maria@example.com', ['applicant']);
    courseId = await seedCourse(database);
    await seedCurriculum(database, courseId);
    applicationId = await seedApplication(database, await seedApplicant(database, maria.id), {
      courseId,
      status: 'submitted',
    });
    await seedDocuments(database, applicationId);
    path = `applications/${applicationId}/decisions`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('is for the registrar only, and never for their own application', async () => {
    const admin = await account('admin@example.com', ['admin']);
    for (const { token } of [maria, admin]) {
      await call('get', path, token).expect(403);
      await call('post', path, token).send({ decision: 'admitted' }).expect(403);
    }

    const both = await account('both@example.com', ['applicant', 'registrar']);
    const own = await seedApplication(database, await seedApplicant(database, both.id), {
      courseId,
      status: 'submitted',
    });
    await call('post', `applications/${own}/decisions`, both.token)
      .send({ decision: 'admitted' })
      .expect(403);
  });

  it('refuses invalid input, a missing application and the removed status route', async () => {
    await call('post', path, registrar.token).send({ decision: 'rejected' }).expect(422);
    const missing = 'applications/00000000-0000-4000-8000-000000000000/decisions';
    await call('get', missing, registrar.token).expect(404);
    await call('post', missing, registrar.token).send({ decision: 'admitted' }).expect(404);
    await call('patch', `applications/${applicationId}/status`, registrar.token)
      .send({ status: 'admitted' })
      .expect(404);
  });

  it('admits, and the applicant becomes a student at once', async () => {
    await call('get', 'students/me', maria.token).expect(403);
    const waitlisted = await call('post', path, registrar.token)
      .send({ decision: 'waitlisted' })
      .expect(201);
    expect(waitlisted.body).not.toHaveProperty('student');
    // To the account's address: the seeded profile has another one.
    const waiting = await vi.waitFor(() => mailbox.assertSent({ mail: ApplicationWaitlistedMail }));
    expect(waiting.to.map(({ address }) => address)).toEqual(['maria@example.com']);
    expect(waiting.link().href).toBe(`http://localhost:3002/applications/${applicationId}`);

    const admitted = await call('post', path, registrar.token)
      .send({ decision: 'admitted' })
      .expect(201);
    expect(admitted.body).toMatchObject({
      applicationId,
      decision: 'admitted',
      reason: null,
      decidedBy: registrar.id,
      student: { studentNumber: '2027-00001', name: 'Maria Dela Cruz', courseId },
    });

    const welcome = await vi.waitFor(() =>
      mailbox.assertSent({ to: 'maria@example.com', mail: ApplicationAdmittedMail }),
    );
    expect(welcome.html).toContain('2027-00001');
    expect(welcome.html).toContain('2027–2028');

    await call('get', path, registrar.token)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          data: [{ decision: 'admitted' }, { decision: 'waitlisted' }],
          meta: { total: 2 },
        }),
      );
    await call('get', 'students/me', maria.token)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveProperty('studentNumber', '2027-00001'));
    // Still an applicant: she sees the status, but not the decisions.
    await call('get', `applications/${applicationId}`, maria.token)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveProperty('status', 'admitted'));
    await call('get', path, maria.token).expect(403);

    await call('post', path, registrar.token)
      .send({ decision: 'admitted' })
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'already-admitted'));
    await call('post', `applications/${applicationId}/documents`, registrar.token)
      .field('type', 'identification')
      .attach('file', Buffer.from('%PDF-1.4\n%test\n'), 'id.pdf')
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'application-decided'));
  });

  it('emails a rejection without its reason, and nothing for a decision that rolls back', async () => {
    const juan = await account('juan@example.com', ['applicant']);
    // Its course has no published curriculum.
    const id = await seedApplication(database, await seedApplicant(database, juan.id), {
      status: 'submitted',
    });
    const decisions = `applications/${id}/decisions`;
    await call('post', decisions, registrar.token)
      .send({ decision: 'admitted' })
      .expect(409)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          rule: 'documents-not-verified',
          documents: [
            { type: 'identification', status: 'missing' },
            { type: 'transcript', status: 'missing' },
            { type: 'photo', status: 'missing' },
          ],
        }),
      );
    await seedDocuments(database, id);
    await call('post', decisions, registrar.token)
      .send({ decision: 'admitted' })
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'no-published-curriculum'));

    const reason = 'Forged transcript';
    await call('post', decisions, registrar.token)
      .send({ decision: 'rejected', reason })
      .expect(201);
    const rejection = await vi.waitFor(() =>
      mailbox.assertSent({ to: 'juan@example.com', mail: ApplicationRejectedMail }),
    );
    expect(rejection.raw).not.toContain(reason);
    expect(rejection.html).not.toContain(reason);
    expect(rejection.text ?? '').not.toContain(reason);
    // Sent after the refused admission, so that one would have shown up by now.
    mailbox.assertNotSent({ to: 'juan@example.com', mail: ApplicationAdmittedMail });
  });
});
