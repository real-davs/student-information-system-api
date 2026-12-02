import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { applications } from '../src/database/schemas/applications/application.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { seedApplicant, seedApplication } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

describe('Admissions summary (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let database: Awaited<ReturnType<typeof createTestDatabase>>['database'];
  let registrar: string;

  const account = async (email: string, roles: RoleEnum[]) => {
    await app.get(UsersRepository).create({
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
    return tokenBody(signedIn).token;
  };

  const summary = (token: string, query = '') =>
    request(app.getHttpServer())
      .get(`/api/v1/admissions/summary${query}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    ({ database } = await createTestDatabase());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(database)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();

    registrar = await account('registrar@example.com', ['registrar']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is for staff who may view every application', async () => {
    await summary(await account('admin@example.com', ['admin'])).expect(200);

    for (const role of ['applicant', 'teacher', 'student'] as const) {
      await summary(await account(`${role}@example.com`, [role])).expect(403);
    }
  });

  it('refuses an invalid number of weeks, or an unknown parameter', async () => {
    for (const query of [
      '?weeks=0',
      '?weeks=27',
      '?weeks=1.5',
      '?weeks=six',
      '?weeks=',
      '?days=3',
    ]) {
      await summary(registrar, query).expect(422);
    }
  });

  it('returns 6 weeks unless asked for another number', async () => {
    for (const [query, weeks] of [
      ['', 6],
      ['?weeks=1', 1],
      ['?weeks=26', 26],
    ] as const) {
      const response = await summary(registrar, query).expect(200);
      expect(response.body).toHaveProperty('submissionsPerWeek.length', weeks);
    }
  });

  it('returns the counts', async () => {
    const id = await seedApplication(database, await seedApplicant(database), {
      status: 'submitted',
    });
    // Nine days ago is always inside the last two full weeks.
    await database
      .update(applications)
      .set({ submittedAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000) })
      .where(eq(applications.id, id));

    const response = await summary(registrar, '?weeks=2').expect(200);
    expect(response.body).toMatchObject({
      statusCounts: { draft: 0, submitted: 1 },
      documentBacklog: { pendingTotal: 0, oldestPendingSince: null },
    });
    const { submissionsPerWeek } = response.body as { submissionsPerWeek: { count: number }[] };
    expect(submissionsPerWeek.reduce((sum, { count }) => sum + count, 0)).toBe(1);
  });
});
