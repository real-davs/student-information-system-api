import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { createTestDatabase } from './helpers/test-database.js';

const MINUTE = 60_000;

/** One profile for every role: 8 hours absolute, 30 minutes idle. */
describe('Session lifetime (e2e)', () => {
  const password = 'correct horse battery';
  const start = new Date('2026-11-29T08:00:00.000Z').getTime();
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

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    // Only the clock: timers keep running, so requests still complete.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const at = (minutes: number) => vi.setSystemTime(start + minutes * MINUTE);

  const signIn = async (email: string) => {
    await app.get(UsersRepository).create({
      name: 'Test',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
    });
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);

    // Eight hours from now.
    expect(response.body).toHaveProperty('expiresAt', '2026-11-29T16:00:00.000Z');

    return tokenBody(response).token;
  };

  const me = (token: string) =>
    request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);

  it('ends a session left idle for 30 minutes', async () => {
    const token = await signIn('idle@example.com');

    at(29);
    await me(token).expect(200);
    // Idle time counts from the last request, not from sign-in.
    at(58);
    await me(token).expect(200);
    at(89);
    await me(token).expect(401);
  });

  it('ends an active session after 8 hours', async () => {
    const token = await signIn('active@example.com');

    for (let minutes = 25; minutes < 8 * 60; minutes += 25) {
      at(minutes);
      await me(token).expect(200);
    }
    at(8 * 60 - 1);
    await me(token).expect(200);
    at(8 * 60);
    await me(token).expect(401);
  });
});
