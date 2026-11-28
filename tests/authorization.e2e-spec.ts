import { PasswordHasher } from "@nestjs/authentication";
import { getDrizzleToken } from "@nestjs/drizzle";
import { InMemoryMailTransport, MailTransport } from "@nestjs/mail";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { UserRolesService } from "../src/users/user-roles.service.js";
import { UsersRepository } from "../src/users/users.repository.js";
import { createTestDatabase } from "./helpers/test-database.js";

const RECORD_ROUTES = ["applicants", "applications", "application/documents"];

describe("Authorization (e2e)", () => {
  const password = "correct horse battery";
  /** The authorization module reports routes without a check as errors. */
  const problems: string[] = [];
  let app: NestExpressApplication;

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

    const record = (message: unknown) => problems.push(String(message));
    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: { log: () => {}, error: record, warn: record },
    });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (
    method: "get" | "post" | "put" | "patch" | "delete",
    path: string,
    token: string,
  ) =>
    request(app.getHttpServer())
      [method](`/api/v1/${path}`)
      .set("Authorization", `Bearer ${token}`);

  /** Creates an account straight in the repository, then signs in over HTTP. */
  const account = async (email: string, { verified = true } = {}) => {
    const { id } = await app.get(UsersRepository).create({
      name: "Test",
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: verified ? new Date() : null,
    });
    const { body } = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-in")
      .send({ email, password })
      .expect(200);

    return { id, token: body.token as string };
  };

  it("declares a check on every route", () => {
    expect(problems.filter((message) => message.includes("no check"))).toEqual(
      [],
    );
  });

  it("lets an unverified user see themselves, resend and sign out", async () => {
    const { token } = await account("new@example.com", { verified: false });

    await call("get", "me", token).expect(200);
    await call("get", "auth/user", token).expect(200);
    await call("post", "auth/email/verification-notification", token).expect(
      202,
    );
    for (const path of [...RECORD_ROUTES, "users"]) {
      await call("get", path, token).expect(403);
    }
    await call("post", "auth/logout", token).expect(204);
    await call("get", "me", token).expect(401);
  });

  it("keeps applicant records to verified admins, applying role changes at once", async () => {
    const admin = await account("admin@example.com");
    const other = await account("other@example.com");
    await app.get(UserRolesService).grant(admin.id, "admin");

    for (const path of RECORD_ROUTES) {
      await call("get", path, admin.token).expect(200);
      await call("get", path, other.token).expect(403);
      await call("post", path, other.token).expect(403);
    }

    await call("put", `users/${other.id}/roles/registrar`, admin.token).expect(
      200,
    );
    for (const path of RECORD_ROUTES) {
      await call("get", path, other.token).expect(403);
    }

    await call("put", `users/${other.id}/roles/admin`, admin.token).expect(200);
    await call("get", "applicants", other.token).expect(200);

    await call("delete", `users/${other.id}/roles/admin`, admin.token).expect(
      200,
    );
    // The same token, now without the role.
    await call("get", "applicants", other.token).expect(403);
  });

  it("limits account routes to the account itself or an admin", async () => {
    const ada = await account("ada@example.com");
    const grace = await account("grace@example.com");

    await call("get", "users", ada.token).expect(403);
    await call("post", "users", ada.token).send({}).expect(403);
    await call("get", `users/${ada.id}`, ada.token).expect(200);
    for (const method of ["get", "patch", "delete"] as const) {
      await call(method, `users/${grace.id}`, ada.token).expect(403);
    }
    await call("put", `users/${ada.id}/roles/admin`, ada.token).expect(403);
    await call("delete", `users/${grace.id}/roles/applicant`, ada.token).expect(
      403,
    );

    await app.get(UserRolesService).grant(ada.id, "admin");

    await call("get", "users", ada.token).expect(200);
    await call("patch", `users/${grace.id}`, ada.token)
      .send({ name: "Grace Hopper" })
      .expect(200);
    await call("put", `users/${grace.id}/roles/owner`, ada.token).expect(400);
    await call("delete", `users/${grace.id}`, ada.token).expect(204);
  });

  it("refuses to remove the last admin", async () => {
    const users = app.get(UsersRepository);
    const admins = (await users.findAll()).filter((user) =>
      user.roles.includes("admin"),
    );
    const solo = await account("solo@example.com");
    await app.get(UserRolesService).grant(solo.id, "admin");
    for (const { id } of admins) await users.revokeRole(id, "admin");

    await call("delete", `users/${solo.id}/roles/admin`, solo.token).expect(
      409,
    );
    await call("delete", `users/${solo.id}`, solo.token).expect(409);
  });

  it("won't make an unverified account staff", async () => {
    const admin = await account("boss@example.com");
    const pending = await account("pending@example.com", { verified: false });
    await app.get(UserRolesService).grant(admin.id, "admin");

    await call("put", `users/${pending.id}/roles/admin`, admin.token).expect(
      409,
    );
  });
});
