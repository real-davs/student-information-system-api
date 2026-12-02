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
import {
  ApplicationSubmittedMail,
  ApplicationUnderReviewMail,
} from '../src/applications/application-status/application-status.mailer.js';
import { UserRolesService } from '../src/users/roles/user-roles.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { everything } from './helpers/list.js';
import { seedCourse } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

const RECORD_ROUTES = ['applicants', 'applications'];

const historySchema = z.looseObject({
  data: z.array(
    z.looseObject({
      subjectType: z.string(),
      event: z.string(),
      causer: z.unknown(),
    }),
  ),
});

describe('Authorization (e2e)', () => {
  const password = 'correct horse battery';
  /** The authorization module reports routes without a check as errors. */
  const mailbox = new InMemoryMailTransport();
  const problems: string[] = [];
  let app: NestExpressApplication;
  let courseId: string;

  const storageRoot = mkdtempSync(join(tmpdir(), 'uploads-'));

  beforeAll(async () => {
    vi.stubEnv('STORAGE_ROOT', storageRoot);
    const { database } = await createTestDatabase();
    courseId = await seedCourse(database);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    const record = (message: unknown) => problems.push(String(message));
    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: { log: () => {}, error: record, warn: record },
    });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(storageRoot, { recursive: true, force: true });
  });

  /** Every file in storage, whatever the disk keeps next to an upload. */
  const storedFiles = () =>
    readdirSync(storageRoot, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .toSorted();

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token: string,
  ) => {
    const agent = request(app.getHttpServer());

    return agent[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);
  };

  /** Creates an account straight in the repository, then signs in over HTTP. */
  const account = async (email: string, { verified = true } = {}) => {
    const { id } = await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: verified ? new Date() : null,
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);

    return { id, token: tokenBody(signedIn).token };
  };

  it('declares a check on every route', () => {
    expect(problems.filter((message) => message.includes('no check'))).toEqual([]);
  });

  it('lets an unverified user see themselves, resend and sign out', async () => {
    const { token } = await account('new@example.com', { verified: false });

    await call('get', 'me', token).expect(200);
    await call('get', 'auth/user', token)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toHaveProperty(
          'permissions',
          expect.arrayContaining(['applications.viewOwn']),
        ),
      );
    await call('post', 'auth/email/verification-notification', token).expect(202);
    for (const path of [...RECORD_ROUTES, 'users']) {
      await call('get', path, token).expect(403);
    }
    await call('post', 'auth/logout', token).expect(204);
    await call('get', 'me', token).expect(401);
  });

  const profile = (email: string) => ({
    firstName: 'Maria',
    middleName: null,
    lastName: 'Dela Cruz',
    suffix: null,
    gender: 'female',
    birthDate: '2008-03-14',
    civilStatus: 'single',
    email,
    contactNumber: '09123456789',
  });
  const draft = () => ({ courseId, intakeSchoolYear: 2027, lastCompletedStep: 1 });

  const submit = (applicationId: string, token: string) =>
    call('post', `applications/${applicationId}/submit`, token).send({ consent: true });

  const upload = (token: string, applicationId: string) =>
    call('post', `applications/${applicationId}/documents`, token)
      .field('type', 'identification')
      .attach('file', Buffer.from('%PDF-1.4\n%test\n'), 'id.pdf');

  /** An applicant with a profile and a draft application. */
  const applicantWithDraft = async (email: string) => {
    const user = await account(email);
    const created = await call('post', 'applicants', user.token).send(profile(email)).expect(201);
    const application = await call('post', 'applications', user.token).send(draft()).expect(201);

    return {
      ...user,
      applicantId: idOf(created),
      applicationId: idOf(application),
    };
  };

  it('keeps each applicant to their own records', async () => {
    const maria = await applicantWithDraft('maria@example.com');
    // The same school year as Maria's.
    const juan = await applicantWithDraft('juan@example.com');
    const document = await upload(maria.token, maria.applicationId).expect(201);
    const theirs = [
      `applicants/${maria.applicantId}`,
      `applications/${maria.applicationId}`,
      `applications/${maria.applicationId}/documents/${idOf(document)}`,
    ];

    for (const path of theirs) {
      await call('get', path, maria.token).expect(200);
      await call('get', path, juan.token).expect(404);
      await call('patch', path, juan.token)
        .send({})
        .expect((response) => {
          // Documents have no update route.
          expect([400, 404, 422]).toContain(response.status);
        });
      // Only admins delete profiles and applications, so the route refuses
      // before looking one up.
      await call('delete', path, juan.token).expect(path.includes('/documents/') ? 404 : 403);
    }
    await submit(maria.applicationId, juan.token).expect(404);
    await call('get', `applications/${maria.applicationId}/documents`, juan.token).expect(404);
    await upload(juan.token, maria.applicationId).expect(404);

    for (const path of RECORD_ROUTES) {
      const response = await call('get', path, juan.token).expect(200);
      const body: unknown = response.body;
      expect(body).toMatchObject({ meta: { page: 1, perPage: 15 } });
      expect(JSON.stringify(body)).not.toContain(maria.applicantId);
      expect(JSON.stringify(body)).not.toContain(maria.applicationId);
    }
  });

  it("pages lists, and refuses what their allow-lists don't offer", async () => {
    const eva = await applicantWithDraft('eva@example.com');

    const listed = await call(
      'get',
      'applications?perPage=1&sort=-createdAt&include=applicant&filter[status]=draft',
      eva.token,
    ).expect(200);
    expect(listed.body).toEqual({
      data: [
        expect.objectContaining({
          id: eva.applicationId,
          applicant: expect.objectContaining({
            id: eva.applicantId,
          }) as unknown,
        }),
      ],
      meta: { page: 1, perPage: 1, total: 1, lastPage: 1 },
    });

    for (const query of ['sort=colour', 'filter[colour]=red', 'perPage=101', 'limit=5']) {
      await call('get', `applications?${query}`, eva.token)
        .expect(422)
        .expect(({ body: error }) =>
          expect(error).toMatchObject({
            message: 'Validation failed',
            errors: expect.any(Array) as unknown,
          }),
        );
    }
    // Only admins may see the accounts behind profiles.
    await call('get', 'applicants?include=user', eva.token)
      .expect(422)
      .expect(({ body: error }) => expect(error).toMatchObject({ errors: [{ path: 'include' }] }));
  });

  it('takes owners and status from the server, not the request', async () => {
    const ana = await account('ana@example.com');

    await call('post', 'applications', ana.token).send(draft()).expect(409, {
      statusCode: 409,
      error: 'Conflict',
      message: 'Create your applicant profile first.',
      rule: 'applicant-profile-missing',
    });
    const created = await call('post', 'applicants', ana.token)
      .send({ ...profile('ana@example.com'), userId: 'someone-else' })
      .expect(201);
    expect(created.body).toMatchObject({ userId: ana.id });
    await call('post', 'applicants', ana.token).send(profile('ana.second@example.com')).expect(409);

    const drafted = await call('post', 'applications', ana.token)
      .send({
        ...draft(),
        status: 'admitted',
        applicantId: '00000000-0000-4000-8000-000000000000',
      })
      .expect(201);
    const body: unknown = drafted.body;
    expect(body).toMatchObject({
      applicantId: idOf(created),
      status: 'draft',
      submittedAt: null,
    });
    await call('patch', `applications/${idOf(drafted)}`, ana.token)
      .send({ status: 'admitted' })
      .expect(200, drafted.body);
    // A duplicate is a plain 409, with no rule code.
    const duplicate = await call('post', 'applications', ana.token).send(draft()).expect(409);
    expect(duplicate.body).not.toHaveProperty('rule');
    await call('patch', 'applicants/' + idOf(created), ana.token)
      .send({ email: 'maria@example.com' })
      .expect(409);
  });

  it('locks records on submit and leaves review to other staff', async () => {
    const lea = await applicantWithDraft('lea@example.com');
    const registrar = await account('registrar@example.com');
    const roles = app.get(UserRolesService);
    await roles.grant(registrar.id, 'registrar');
    const application = `applications/${lea.applicationId}`;
    const applicant = `applicants/${lea.applicantId}`;
    const decisions = `${application}/decisions`;
    const attached = await upload(lea.token, lea.applicationId).expect(201);
    const documents = `${application}/documents`;
    const document = `${documents}/${idOf(attached)}`;

    // Not even her own draft, or her own open profile.
    await call('delete', application, lea.token).expect(403);
    await call('delete', applicant, lea.token).expect(403);

    // A registrar reads drafts, but changes, deletes and submits nothing.
    for (const path of [applicant, application, document]) {
      await call('get', path, registrar.token).expect(200);
      await call('delete', path, registrar.token).expect(403);
    }
    await submit(lea.applicationId, registrar.token).expect(403);
    await call('post', `${application}/start-review`, registrar.token)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'application-not-submitted'));
    await call('post', decisions, registrar.token)
      .send({ decision: 'admitted' })
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'application-not-submitted'));
    await call('post', decisions, lea.token).send({ decision: 'admitted' }).expect(403);

    // Submitting without consent is refused.
    for (const body of [{}, { consent: false }]) {
      await call('post', `${application}/submit`, lea.token).send(body).expect(422);
    }
    const submitted = await submit(lea.applicationId, lea.token).expect(200);
    expect(submitted.body).toMatchObject({
      status: 'submitted',
      submittedAt: expect.any(String) as unknown,
      consentGivenAt: expect.any(String) as unknown,
    });
    await submit(lea.applicationId, lea.token)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'application-not-draft'));
    await vi.waitFor(() =>
      mailbox.assertSent({ to: 'lea@example.com', mail: ApplicationSubmittedMail }),
    );
    await call('patch', applicant, lea.token).send({ firstName: 'Lea' }).expect(403);

    for (const path of [applicant, application, document]) {
      await call('delete', path, lea.token).expect(403);
    }
    await call('patch', application, lea.token)
      .send({ lastCompletedStep: 4 })
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'application-not-draft'));
    await call('patch', applicant, lea.token).send({ firstName: 'Leah' }).expect(403);

    // After submission she may only replace a rejected document.
    await upload(lea.token, lea.applicationId)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'replacement-not-allowed'));
    await call('post', `${document}/verify`, lea.token).send({ status: 'verified' }).expect(403);
    await call('post', `${document}/verify`, registrar.token)
      .send({ status: 'rejected' })
      .expect(422);
    await call('post', `${document}/verify`, registrar.token)
      .send({ status: 'rejected', remarks: 'Blurry, upload a clearer scan' })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ status: 'rejected', verifiedBy: registrar.id }),
      );
    const replacement = await upload(lea.token, lea.applicationId).expect(201);
    expect(replacement.body).toMatchObject({ status: 'pending', uploadedBy: lea.id });
    await upload(lea.token, lea.applicationId)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'replacement-not-allowed'));
    // The registrar may upload any document while undecided.
    await upload(registrar.token, lea.applicationId)
      .expect(201)
      .expect(({ body }) => expect(body).toHaveProperty('uploadedBy', registrar.id));
    await call('get', documents, lea.token)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveProperty(['meta', 'total'], 3));

    for (const refused of ['draft', 'under-review']) {
      await call('post', decisions, registrar.token).send({ decision: refused }).expect(422);
    }
    await call('post', `${application}/start-review`, registrar.token)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveProperty('status', 'under-review'));
    await vi.waitFor(() =>
      mailbox.assertSent({ to: 'lea@example.com', mail: ApplicationUnderReviewMail }),
    );

    // Staff roles don't let her review herself.
    for (const staff of ['registrar', 'admin'] as const) {
      await roles.grant(lea.id, staff);
    }
    await call('post', `${application}/start-review`, lea.token).expect(403);
    await call('post', decisions, lea.token).send({ decision: 'admitted' }).expect(403);

    // As an admin she may now edit and delete what was locked.
    await call('delete', document, lea.token).expect(200);
    await call('get', document, lea.token).expect(404);
    await call('post', `${document}/restore`, lea.token).expect(200);
    await call('delete', `${document}/force`, lea.token)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'record-not-deleted'));
    // Every document goes for good before the application can.
    const listed = await call('get', documents, lea.token).expect(200);
    const { data } = z.object({ data: z.array(z.object({ id: z.string() })) }).parse(listed.body);
    for (const { id } of data) {
      await call('delete', `${documents}/${id}`, lea.token).expect(200);
      await call('delete', `${documents}/${id}/force`, lea.token).expect(200);
    }
    await call('delete', application, lea.token).expect(200);
    await call('get', application, lea.token).expect(404);
    await call('get', 'applications?filter[trashed]=only', lea.token)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveProperty(['meta', 'total'], 1));
    await call('post', `${application}/restore`, lea.token).expect(200);
    await call('delete', `${application}/force`, lea.token)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'record-not-deleted'));
    await call('delete', application, lea.token).expect(200);
    // The profile can't go for good while the deleted application exists.
    await call('delete', `${application}/force`, lea.token).expect(200);
    await call('delete', applicant, lea.token).expect(200);
    await call('get', applicant, lea.token).expect(404);
    await call('post', 'applications', lea.token)
      .send(draft())
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'applicant-profile-missing'));
    await call('post', `${applicant}/restore`, lea.token).expect(200);
    await call('delete', `${applicant}/force`, lea.token)
      .expect(409)
      .expect(({ body }) => expect(body).toHaveProperty('rule', 'record-not-deleted'));
    await call('delete', applicant, lea.token).expect(200);
    await call('delete', `${applicant}/force`, lea.token).expect(200);
  });

  it('lets a registrar draft for an applicant, who then submits', async () => {
    const nina = await account('nina@example.com');
    const created = await call('post', 'applicants', nina.token)
      .send(profile('nina@example.com'))
      .expect(201);
    const registrar = await account('drafting@example.com');
    const roles = app.get(UserRolesService);
    await roles.grant(registrar.id, 'registrar');
    await roles.revoke(registrar.id, 'applicant');
    const body = { ...draft(), applicantId: idOf(created) };

    await call('post', 'applications', registrar.token).send(draft()).expect(422);
    await call('post', 'applications', registrar.token)
      .send({ ...body, applicantId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
    await call('post', 'applications', registrar.token)
      .send({ ...body, consent: true })
      .expect(422);
    const drafted = await call('post', 'applications', registrar.token).send(body).expect(201);
    expect(drafted.body).toMatchObject({
      applicantId: idOf(created),
      createdBy: registrar.id,
      consentGivenAt: null,
    });
    const path = `applications/${idOf(drafted)}`;

    await submit(idOf(drafted), registrar.token).expect(403);
    await call('patch', path, registrar.token).send({ lastCompletedStep: 2 }).expect(403);

    await call('patch', path, nina.token).send({ lastCompletedStep: 2 }).expect(200);
    await call('get', `${path}?include=applicant,course`, nina.token)
      .expect(200)
      .expect(({ body: shown }) =>
        expect(shown).toMatchObject({
          status: 'draft',
          lastCompletedStep: 2,
          documentsCount: 0,
          verifiedDocumentsCount: 0,
          applicant: { id: idOf(created) },
          course: { id: courseId },
        }),
      );
    // A search could reveal whether a name exists.
    await call('get', 'applications?filter[search]=maria', nina.token).expect(422);
    await call('get', 'applications?filter[search]=maria', registrar.token).expect(200);
    await call('get', `${path}?include=colour`, nina.token).expect(422);
    await submit(idOf(drafted), nina.token).expect(200);
    await call('get', path, nina.token)
      .expect(200)
      .expect(({ body: shown }) => expect(shown).toHaveProperty('status', 'submitted'));
  });

  it('leaves no file behind when an upload is refused', async () => {
    const rita = await applicantWithDraft('rita@example.com');
    const other = await applicantWithDraft('other.owner@example.com');
    const before = storedFiles();

    await upload(rita.token, rita.applicationId).expect(201);
    const kept = storedFiles();
    // So the checks below look where uploads really go.
    expect(kept.length).toBeGreaterThan(before.length);

    await upload(rita.token, other.applicationId).expect(404);
    await upload(rita.token, '00000000-0000-4000-8000-000000000000').expect(404);
    await call('post', `applications/${rita.applicationId}/documents`, rita.token)
      .field('type', 'passport')
      .attach('file', Buffer.from('%PDF-1.4\n%test\n'), 'id.pdf')
      .expect(422);
    await submit(rita.applicationId, rita.token).expect(200);
    await upload(rita.token, rita.applicationId).expect(409);

    // The interceptor removes files for refused input just after responding.
    await vi.waitFor(() => expect(storedFiles()).toEqual(kept));
  });

  it('applies role changes to the same token at once', async () => {
    const admin = await account('admin@example.com');
    const other = await account('changing@example.com');
    await app.get(UserRolesService).grant(admin.id, 'admin');
    const roles = (method: 'put' | 'delete', name: string) =>
      call(method, `users/${other.id}/roles/${name}`, admin.token).expect(200);

    await roles('delete', 'applicant');
    for (const path of RECORD_ROUTES) {
      await call('get', path, other.token).expect(403);
    }
    await roles('put', 'teacher');
    await call('get', 'applicants', other.token).expect(403);

    await roles('put', 'registrar');
    await call('get', 'applicants', other.token).expect(200);
    await call('post', 'applicants', other.token).send({}).expect(403);

    await roles('delete', 'registrar');
    await call('get', 'applicants', other.token).expect(403);
  });

  it('limits account routes to the account itself or an admin', async () => {
    const ada = await account('ada@example.com');
    const grace = await account('grace@example.com');

    await call('get', 'users', ada.token).expect(403);
    await call('post', 'users', ada.token).send({}).expect(403);
    await call('get', `users/${ada.id}`, ada.token).expect(200);
    for (const method of ['get', 'patch'] as const) {
      await call(method, `users/${grace.id}`, ada.token).expect(403);
    }
    for (const action of ['deactivate', 'activate']) {
      await call('post', `users/${grace.id}/${action}`, ada.token).expect(403);
      await call('post', `users/${ada.id}/${action}`, ada.token).expect(403);
    }
    await call('put', `users/${ada.id}/roles/admin`, ada.token).expect(403);
    await call('delete', `users/${grace.id}/roles/applicant`, ada.token).expect(403);

    await app.get(UserRolesService).grant(ada.id, 'admin');

    await call('get', 'users', ada.token).expect(200);
    await call('patch', `users/${grace.id}`, ada.token)
      .send({ firstName: 'Grace', lastName: 'Hopper' })
      .expect(200);
    await call('put', `users/${grace.id}/roles/owner`, ada.token).expect(422);
    await call('post', `users/${grace.id}/deactivate`, ada.token).expect(200);
    await call('post', `users/${grace.id}/activate`, ada.token).expect(200);
    // Accounts are deactivated, never deleted.
    await call('delete', `users/${grace.id}`, ada.token).expect(404);
  });

  it('refuses to remove the last admin', async () => {
    const users = app.get(UsersRepository);
    const admins = (await users.findAll(everything())).data.filter((user) =>
      user.roles.includes('admin'),
    );
    const solo = await account('solo@example.com');
    await app.get(UserRolesService).grant(solo.id, 'admin');
    for (const { id } of admins) await users.revokeRole(id, 'admin');

    await call('delete', `users/${solo.id}/roles/admin`, solo.token).expect(409);
    // Nor can the last admin lock themselves out.
    await call('post', `users/${solo.id}/deactivate`, solo.token).expect(409);
  });

  it("won't make an unverified account staff", async () => {
    const admin = await account('boss@example.com');
    const pending = await account('pending@example.com', { verified: false });
    await app.get(UserRolesService).grant(admin.id, 'admin');

    await call('put', `users/${pending.id}/roles/admin`, admin.token).expect(409);
  });

  it("shows an application's history to staff only, and takes no writes", async () => {
    const maria = await applicantWithDraft('history@example.com');
    const document = await upload(maria.token, maria.applicationId).expect(201);
    await call(
      'delete',
      `applications/${maria.applicationId}/documents/${idOf(document)}`,
      maria.token,
    ).expect(200);
    await submit(maria.applicationId, maria.token).expect(200);
    const registrar = await account('auditor@example.com');
    await app.get(UserRolesService).grant(registrar.id, 'registrar');

    await call('get', 'audit-log', maria.token).expect(403);
    const history = await call(
      'get',
      `audit-log?filter[applicationId]=${maria.applicationId}&include=causer&sort=id`,
      registrar.token,
    ).expect(200);
    const body = historySchema.parse(history.body);

    expect(body.data.map((entry) => [entry.subjectType, entry.event])).toEqual([
      ['application', 'created'],
      ['application-document', 'created'],
      ['application-document', 'deleted'],
      ['application', 'submitted'],
    ]);
    expect(body.data[0]?.causer).toEqual({ id: maria.id, name: 'Test' });
    expect(JSON.stringify(body)).not.toMatch(/"path"|password/);

    for (const method of ['post', 'patch', 'delete'] as const) {
      await call(method, 'audit-log', registrar.token).expect(404);
    }
  });

  it('keeps evaluation notes to the registrar, append-only', async () => {
    const maria = await applicantWithDraft('notes@example.com');
    await submit(maria.applicationId, maria.token).expect(200);
    const registrar = await account('notes.registrar@example.com');
    await app.get(UserRolesService).grant(registrar.id, 'registrar');
    const notes = `applications/${maria.applicationId}/notes`;

    // Not even on her own application.
    await call('get', notes, maria.token).expect(403);
    await call('post', notes, maria.token).send({ body: 'Mine.' }).expect(403);

    const first = await call('post', notes, registrar.token)
      .send({ body: 'Called the school.' })
      .expect(201);
    expect(first.body).toMatchObject({
      applicationId: maria.applicationId,
      authorId: registrar.id,
      authorName: 'Test',
      body: 'Called the school.',
    });
    const second = await call('post', notes, registrar.token)
      .send({ body: 'Interviewed.' })
      .expect(201);
    await call('post', notes, registrar.token).send({ body: '   ' }).expect(422);
    await call('post', notes, registrar.token)
      .send({ body: 'x'.repeat(5001) })
      .expect(422);
    await call(
      'get',
      'applications/00000000-0000-4000-8000-000000000000/notes',
      registrar.token,
    ).expect(404);

    const listed = await call('get', notes, registrar.token).expect(200);
    expect(listed.body).toMatchObject({
      data: [{ id: idOf(second) }, { id: idOf(first) }],
      meta: { total: 2 },
    });

    // No update or delete routes.
    for (const method of ['patch', 'delete'] as const) {
      await call(method, `${notes}/${idOf(first)}`, registrar.token)
        .send({ body: 'Edited.' })
        .expect(404);
    }

    const history = await call(
      'get',
      `audit-log?filter[applicationId]=${maria.applicationId}&filter[subjectType]=evaluation-note&include=causer`,
      registrar.token,
    ).expect(200);
    expect(historySchema.parse(history.body).data).toEqual([
      expect.objectContaining({ event: 'created', causer: { id: registrar.id, name: 'Test' } }),
      expect.objectContaining({ event: 'created', causer: { id: registrar.id, name: 'Test' } }),
    ]);
  });
});
