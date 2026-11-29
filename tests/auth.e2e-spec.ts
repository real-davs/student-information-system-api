import { PasswordHasher } from "@nestjs/authentication";
import { getDrizzleToken } from "@nestjs/drizzle";
import { InMemoryMailTransport, MailTransport } from "@nestjs/mail";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { UsersRepository } from "../src/users/users.repository.js";
import type { User } from "../src/users/users.schema.js";
import { createTestDatabase } from "./helpers/test-database.js";
import { defined } from "../src/lib/utils.js";
import { idOf, tokenBody } from "./helpers/body.js";

/** Stands in for the users table: the real repository is covered by its own spec. */
class InMemoryUsers {
  private readonly rows = new Map<string, User & { password: string }>();

  private nextId = 1;

  async create(input: { name: string; email: string; passwordHash: string }) {
    const row = {
      id: `user-${this.nextId++}`,
      name: input.name,
      email: input.email,
      password: input.passwordHash,
      emailVerifiedAt: null,
      roles: ["applicant" as const],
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
    row.email = input.email ?? row.email;
    return toUser(row);
  }

  async delete(id: string) {
    return this.rows.delete(id);
  }

  private byEmail(email: string) {
    return [...this.rows.values()].find((row) => row.email === email);
  }
}

const toUser = ({ id, name, email, emailVerifiedAt, roles }: User): User => ({
  id,
  name,
  email,
  emailVerifiedAt,
  roles,
});

describe("Auth (e2e)", () => {
  const mailbox = new InMemoryMailTransport();
  const email = "ada@example.com";
  const password = "correct horse battery";
  const newPassword = "staple battery horse correct";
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
      name: "Ada",
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).send(body);

  const login = (pw = password) =>
    post("auth/sign-in", { email, password: pw });

  const me = (token: string) =>
    request(app.getHttpServer())
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

  // The templates render here too, so a missing template or layout fails the test.
  const tokenFrom = (path: string, to = email) =>
    vi
      .waitFor(() => mailbox.assertSent({ to }).link(path))
      .then((link) => defined(link.searchParams.get("token")));

  it("rejects /me without a session", async () => {
    await request(app.getHttpServer()).get("/api/v1/me").expect(401);
  });

  it("validates request bodies", async () => {
    await post("auth/sign-up", {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "nope",
      password,
    }).expect(422);
    await post("auth/email/verify", {}).expect(422);
  });

  it("issues a bearer token and revokes it on logout", async () => {
    const response = await login().expect(200);
    const { headers } = response;
    const body = tokenBody(response);

    expect(body).toEqual({
      token: expect.any(String) as unknown,
      expiresAt: expect.any(String) as unknown,
      user: {
        id: expect.any(String) as unknown,
        name: "Ada",
        email,
        emailVerifiedAt: null,
        roles: ["applicant"],
      },
    });

    expect(headers["set-cookie"]).toBeUndefined();

    await me(body.token).expect(200);

    await post("auth/logout")
      .set("Authorization", `Bearer ${body.token}`)
      .expect(204);

    await me(body.token).expect(401);
  });

  it("registers a user, who can verify and change only their own account", async () => {
    const grace = "grace@example.com";
    const registration = await post("auth/sign-up", {
      firstName: "Grace",
      lastName: "Hopper",
      email: grace,
      password,
    }).expect(201);

    expect(registration.body).toEqual({
      id: expect.any(String) as unknown,
      name: "Grace Hopper",
      email: grace,
      emailVerifiedAt: null,
      roles: ["applicant"],
    });
    expect(registration.headers["set-cookie"]).toBeUndefined();
    const verification = await tokenFrom("/verify-email", grace);

    const body = tokenBody(
      await post("auth/sign-in", { email: grace, password }).expect(200),
    );
    const authorization = `Bearer ${body.token}`;
    const users = () =>
      request(app.getHttpServer())
        .get("/api/v1/users")
        .set("Authorization", authorization);
    const rename = (id: string, changes: object) =>
      request(app.getHttpServer())
        .patch(`/api/v1/users/${id}`)
        .set("Authorization", authorization)
        .send(changes);

    await users().expect(403);
    await post("auth/email/verify", { token: verification }).expect(200);
    // Listing every account is for admins.
    await users().expect(403);

    const ada = defined(await app.get(UsersRepository).findByEmail(email));
    await rename(ada.id, { email: "taken-over@example.com" }).expect(403);
    await expect(
      app.get(UsersRepository).findById(ada.id),
    ).resolves.toMatchObject({ email });

    const renamed = await rename(idOf(registration), {
      firstName: "Grace",
      middleName: "Brewster",
      lastName: "Hopper",
    }).expect(200);
    expect(renamed.body).toMatchObject({ name: "Grace Brewster Hopper" });
  });

  it("lets a user delete only their own account", async () => {
    const linus = "linus@example.com";
    const credentials = { email: linus, password };
    const registration = await post("auth/sign-up", {
      firstName: "Linus",
      lastName: "Torvalds",
      email: linus,
      password,
    }).expect(201);
    await post("auth/email/verify", {
      token: await tokenFrom("/verify-email", linus),
    }).expect(200);

    const body = tokenBody(await post("auth/sign-in", credentials).expect(200));
    const remove = (id: string) =>
      request(app.getHttpServer())
        .delete(`/api/v1/users/${id}`)
        .set("Authorization", `Bearer ${body.token}`);

    const ada = defined(await app.get(UsersRepository).findByEmail(email));
    await remove(ada.id).expect(403);
    await expect(
      app.get(UsersRepository).findById(ada.id),
    ).resolves.not.toBeNull();

    await remove(idOf(registration)).expect(204);
    await expect(
      app.get(UsersRepository).findById(idOf(registration)),
    ).resolves.toBeNull();

    // Neither the old token nor the password works any more.
    await me(body.token).expect(401);
    await post("auth/sign-in", credentials).expect(401);
  });

  it("verified the email address", async () => {
    const body = tokenBody(await login().expect(200));

    await post("auth/email/verification-notification")
      .set("Authorization", `Bearer ${body.token}`)
      .expect(202);

    const token = await tokenFrom("/verify-email");

    await post("auth/email/verify", { token }).expect(200);
  });

  it("resets a forgotten password and ends older sessions", async () => {
    const body = tokenBody(await login().expect(200));

    await me(body.token).expect(200);

    mailbox.clear();

    await post("auth/password/forgot", { email }).expect(202);

    const token = await tokenFrom("reset-password");

    await post("auth/password/reset", {
      token,
      password: newPassword,
    }).expect(200);

    await me(body.token).expect(401);
    await post("auth/sign-in", { email, password }).expect(401);
    await post("auth/sign-in", {
      email,
      password: newPassword,
    }).expect(200);
  });
});
