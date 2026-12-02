import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { User } from '../src/users/entities/user.entity.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { WelcomeMail } from '../src/auth/password-reset/password-reset.mailer.js';
import { defined } from '../src/lib/utils.js';
import {
  AccountDeactivatedMail,
  AccountReactivatedMail,
} from '../src/users/account-status/account-status.mailer.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { idOf, tokenBody } from './helpers/body.js';
import { createTestDatabase } from './helpers/test-database.js';

/** Stands in for the users table: the real repository is covered by its own spec. */
class InMemoryUsers {
  private readonly rows = new Map<string, User & { password: string | null }>();

  private nextId = 1;

  async create(input: {
    name: string;
    email: string;
    passwordHash: string | null;
    emailVerifiedAt?: Date | null;
    roles?: User['roles'];
  }) {
    const row = {
      id: `user-${this.nextId++}`,
      name: input.name,
      email: input.email.toLowerCase(),
      password: input.passwordHash,
      emailVerifiedAt: input.emailVerifiedAt?.toISOString() ?? null,
      deactivatedAt: null as string | null,
      roles: input.roles ?? ['applicant' as const],
    };
    this.rows.set(row.id, row);
    return toUser(row);
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? toUser(row) : null;
  }

  async findByEmail(email: string) {
    const row = this.byEmail(email);
    return row ? toUser(row) : null;
  }

  async findCredentials(email: string) {
    const row = this.byEmail(email);
    return row ? { user: toUser(row), password: row.password } : null;
  }

  async updatePasswordHash(id: string, passwordHash: string) {
    defined(this.rows.get(id)).password = passwordHash;
  }

  async markEmailVerified(id: string, email: string) {
    const row = this.rows.get(id);
    if (row?.email !== email) return false;
    row.emailVerifiedAt = new Date().toISOString();
    return true;
  }

  async update(input: { id: string; name?: string; email?: string }) {
    const row = this.rows.get(input.id);
    if (!row) return null;
    row.name = input.name ?? row.name;
    // Like the real repository: a new address is unverified.
    if (input.email !== undefined && input.email !== row.email) row.emailVerifiedAt = null;
    row.email = input.email ?? row.email;
    return toUser(row);
  }

  async deactivate(id: string) {
    return this.setStatus(id, new Date().toISOString());
  }

  async activate(id: string) {
    return this.setStatus(id, null);
  }

  private setStatus(id: string, deactivatedAt: string | null) {
    const row = this.rows.get(id);
    if (!row) return null;
    const changed = (row.deactivatedAt === null) !== (deactivatedAt === null);
    if (changed) row.deactivatedAt = deactivatedAt;
    return { user: toUser(row), changed };
  }

  private byEmail(email: string) {
    return [...this.rows.values()].find((row) => row.email === email);
  }
}

const toUser = ({ id, name, email, emailVerifiedAt, deactivatedAt, roles }: User): User => ({
  id,
  name,
  email,
  emailVerifiedAt,
  deactivatedAt,
  roles,
});

describe('Auth (e2e)', () => {
  const mailbox = new InMemoryMailTransport();
  const email = 'ada@example.com';
  const password = 'correct horse battery';
  const newPassword = 'staple battery horse correct';
  let app: NestExpressApplication;

  beforeAll(async () => {
    // Sessions and email tokens are stored in the database, so it needs its tables.
    const { database } = await createTestDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(UsersRepository)
      .useValue(new InMemoryUsers())
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureApp(app);
    await app.init();

    await app.get(UsersRepository).create({
      name: 'Ada',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).send(body);

  const login = (pw = password) => post('auth/sign-in', { email, password: pw });

  const me = (token: string) =>
    request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);

  /** AUTH_URL's default: the auth app shared by every portal, not this API. */
  const authApp = 'http://localhost:3001';

  // The templates render here too, so a missing template or layout fails the test.
  const tokenFrom = (path: string, to = email) =>
    vi
      .waitFor(() => mailbox.assertSent({ to }).link(path))
      .then((link) => {
        expect(link.origin).toBe(authApp);
        return defined(link.searchParams.get('token'));
      });

  it('rejects /me without a session', async () => {
    await request(app.getHttpServer()).get('/api/v1/me').expect(401);
  });

  it('validates request bodies', async () => {
    await post('auth/sign-up', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'nope',
      password,
    }).expect(422);
    await post('auth/email/verify', {}).expect(422);
  });

  it('issues a bearer token and revokes it on logout', async () => {
    const response = await login().expect(200);
    const { headers } = response;
    const body = tokenBody(response);

    expect(body).toEqual({
      token: expect.any(String) as unknown,
      expiresAt: expect.any(String) as unknown,
      user: {
        id: expect.any(String) as unknown,
        name: 'Ada',
        email,
        emailVerifiedAt: null,
        deactivatedAt: null,
        roles: ['applicant'],
      },
    });

    expect(headers['set-cookie']).toBeUndefined();

    await me(body.token).expect(200);

    await post('auth/logout').set('Authorization', `Bearer ${body.token}`).expect(204);

    await me(body.token).expect(401);
  });

  it('registers a user, who can verify and change only their own account', async () => {
    const grace = 'grace@example.com';
    const registration = await post('auth/sign-up', {
      firstName: 'Grace',
      lastName: 'Hopper',
      email: grace,
      password,
    }).expect(201);

    expect(registration.body).toEqual({
      id: expect.any(String) as unknown,
      name: 'Grace Hopper',
      email: grace,
      emailVerifiedAt: null,
      deactivatedAt: null,
      roles: ['applicant'],
    });
    expect(registration.headers['set-cookie']).toBeUndefined();
    const verification = await tokenFrom('/verify-email', grace);

    const body = tokenBody(await post('auth/sign-in', { email: grace, password }).expect(200));
    const authorization = `Bearer ${body.token}`;
    const users = () =>
      request(app.getHttpServer()).get('/api/v1/users').set('Authorization', authorization);
    const rename = (id: string, changes: object) =>
      request(app.getHttpServer())
        .patch(`/api/v1/users/${id}`)
        .set('Authorization', authorization)
        .send(changes);

    await users().expect(403);
    await post('auth/email/verify', { token: verification }).expect(200);
    // Listing every account is for admins.
    await users().expect(403);

    const ada = defined(await app.get(UsersRepository).findByEmail(email));
    await rename(ada.id, { email: 'taken-over@example.com' }).expect(403);
    await expect(app.get(UsersRepository).findById(ada.id)).resolves.toMatchObject({ email });

    const renamed = await rename(idOf(registration), {
      firstName: 'Grace',
      middleName: 'Brewster',
      lastName: 'Hopper',
    }).expect(200);
    expect(renamed.body).toMatchObject({ name: 'Grace Brewster Hopper' });

    // A new address is unverified: it ends the sessions and is sent a fresh link.
    const moved = 'grace.hopper@example.com';
    const changed = await rename(idOf(registration), { email: moved }).expect(200);
    expect(changed.body).toMatchObject({ email: moved, emailVerifiedAt: null });
    await users().expect(401);
    const reverification = await tokenFrom('/verify-email', moved);
    const verified = await post('auth/email/verify', { token: reverification }).expect(200);
    expect(verified.body).toEqual({ email: moved, emailVerified: true });
  });

  it('welcomes a staff-created account, then deactivates and reactivates it', async () => {
    const linus = 'linus@example.com';
    const adminEmail = 'admin@example.com';
    const users = app.get(UsersRepository);
    const admin = await users.create({
      name: 'Admin',
      email: adminEmail,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles: ['admin'],
    });
    const asAdmin = tokenBody(
      await post('auth/sign-in', { email: adminEmail, password }).expect(200),
    ).token;
    const authed = (method: 'post' | 'delete', path: string, body = {}) => {
      const server = request(app.getHttpServer());
      const url = `/api/v1/${path}`;
      return (method === 'post' ? server.post(url) : server.delete(url))
        .set('Authorization', `Bearer ${asAdmin}`)
        .send(body);
    };

    // An admin creates the account: no password, the roles given.
    const created = await authed('post', 'users', {
      firstName: 'Linus',
      lastName: 'Torvalds',
      email: linus,
      roles: ['teacher'],
    }).expect(201);
    expect(created.body).toMatchObject({
      name: 'Linus Torvalds',
      roles: ['teacher'],
      emailVerifiedAt: null,
      deactivatedAt: null,
    });
    const id = idOf(created);
    await post('auth/sign-in', { email: linus, password }).expect(401);

    // The welcome link sets the password, which also verifies the address.
    await vi.waitFor(() => mailbox.assertSent({ to: linus, mail: WelcomeMail }));
    await post('auth/password/reset', {
      token: await tokenFrom('/reset-password', linus),
      password,
    }).expect(200);
    await expect(users.findById(id)).resolves.toMatchObject({
      emailVerifiedAt: expect.any(String) as unknown,
    });
    const body = tokenBody(
      await post('auth/sign-in', {
        email: linus,
        password,
      }).expect(200),
    );
    await me(body.token).expect(200);

    // Deactivating ends the session and blocks sign-in; nobody deactivates themselves.
    await authed('post', `users/${admin.id}/deactivate`).expect(409);
    const deactivated = await authed('post', `users/${id}/deactivate`).expect(200);
    expect(deactivated.body).toMatchObject({ deactivatedAt: expect.any(String) as unknown });
    // Emailed once the change commits; the refused change emailed nobody.
    const goodbye = await vi.waitFor(() =>
      mailbox.assertSent({ to: linus, mail: AccountDeactivatedMail }),
    );
    expect(goodbye.links).toEqual([]);
    mailbox.assertNotSent({ to: adminEmail, mail: AccountDeactivatedMail });
    // Deactivating again changes nothing, and sends nothing.
    mailbox.clear();
    await authed('post', `users/${id}/deactivate`).expect(200);
    await me(body.token).expect(401);
    const refused = await post('auth/sign-in', {
      email: linus,
      password,
    }).expect(403);
    expect(refused.body).toMatchObject({ message: 'This account has been deactivated.' });

    await authed('post', `users/${id}/activate`).expect(200);
    const welcomeBack = await vi.waitFor(() =>
      mailbox.assertSent({ to: linus, mail: AccountReactivatedMail }),
    );
    expect(welcomeBack.link('/sign-in').href).toBe(`${authApp}/sign-in`);
    // Sent after the repeated deactivation, so that one would have shown up by now.
    mailbox.assertNotSent({ to: linus, mail: AccountDeactivatedMail });
    const again = tokenBody(
      await post('auth/sign-in', {
        email: linus,
        password,
      }).expect(200),
    );

    // A session that outlived its deactivation is refused, and ended.
    await users.deactivate(id);
    await me(again.token).expect(403);
    await me(again.token).expect(401);

    // Accounts are deactivated, never deleted.
    await authed('delete', `users/${id}`).expect(404);
  });

  it('verified the email address', async () => {
    const body = tokenBody(await login().expect(200));

    await post('auth/email/verification-notification')
      .set('Authorization', `Bearer ${body.token}`)
      .expect(202);

    const token = await tokenFrom('/verify-email');

    await post('auth/email/verify', { token }).expect(200);
  });

  it('resets a forgotten password and ends older sessions', async () => {
    const body = tokenBody(await login().expect(200));

    await me(body.token).expect(200);

    mailbox.clear();

    await post('auth/password/forgot', { email }).expect(202);

    const token = await tokenFrom('reset-password');

    await post('auth/password/reset', {
      token,
      password: newPassword,
    }).expect(200);

    await me(body.token).expect(401);
    await post('auth/sign-in', { email, password }).expect(401);
    await post('auth/sign-in', {
      email,
      password: newPassword,
    }).expect(200);
  });
});
