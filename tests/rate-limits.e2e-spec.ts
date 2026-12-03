import type { NestExpressApplication } from '@nestjs/platform-express';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { errorResponse } from '../src/openapi/responses.js';
import { createTestDatabase, type TestDatabase } from './helpers/test-database.js';

/**
 * Behind the admission portal's server, every applicant reaches the API from that
 * server's address. TRUST_PROXY lets it forward each client's own address.
 */
describe('Rate limits (e2e)', () => {
  let app: NestExpressApplication | undefined;
  let testDatabase: TestDatabase;

  // One database, started outside the tests' time limit: starting PGlite takes a few seconds.
  beforeAll(async () => {
    testDatabase = await createTestDatabase();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  /** A fresh app, so each test starts with empty rate-limit counters. */
  const start = async (trustProxy?: string) => {
    vi.stubEnv('TRUST_PROXY', trustProxy);
    await testDatabase.clear();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(testDatabase.database)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();

    return app;
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  /** `POST /auth/password/forgot` allows 10 per IP and 3 per address, every 15 minutes. */
  const forgot = (server: NestExpressApplication, email: string, clientIp: string) =>
    request(server.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .set('X-Forwarded-For', clientIp)
      .send({ email });

  it("counts a trusted proxy's clients by their own address", async () => {
    const server = await start('loopback');

    for (let i = 0; i < 10; i++) {
      await forgot(server, `user${i}@example.com`, '203.0.113.1').expect(202);
    }
    await forgot(server, 'another@example.com', '203.0.113.1')
      .expect(429)
      .expect(({ body }) => errorResponse.strict().parse(body));
    // Another applicant behind the same portal server has their own limit.
    await forgot(server, 'another@example.com', '203.0.113.2').expect(202);
  });

  it('ignores X-Forwarded-For from a server it does not trust', async () => {
    const server = await start();

    for (let i = 0; i < 10; i++) {
      await forgot(server, `user${i}@example.com`, `203.0.113.${i}`).expect(202);
    }
    // Faking another address gets nobody past the limit.
    await forgot(server, 'another@example.com', '198.51.100.7').expect(429);
  });

  it('limits an address from every IP address together', async () => {
    const server = await start('loopback');

    for (let i = 0; i < 3; i++) {
      await forgot(server, 'ada@example.com', `203.0.113.${i}`).expect(202);
    }
    await forgot(server, 'ada@example.com', '198.51.100.7').expect(429);
  });
});
