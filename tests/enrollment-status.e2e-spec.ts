import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { RoleEnum } from '../src/lib/enums/role.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { tokenBody } from './helpers/body.js';
import { seedRequirement, seedStudent, seedStudentRequirement } from './helpers/seed.js';
import { createTestDatabase } from './helpers/test-database.js';

const missingId = '00000000-0000-4000-8000-000000000000';

describe('Enrollment status (e2e)', () => {
  const password = 'correct horse battery';
  let app: NestExpressApplication;
  let studentId: string;

  const signIn = async (role: RoleEnum) => {
    const email = `${role}@example.com`;
    await app.get(UsersRepository).create({
      name: 'Maria Dela Cruz',
      email,
      passwordHash: await app.get(PasswordHasher).hash(password),
      emailVerifiedAt: new Date(),
      roles: [role],
    });
    const signedIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return tokenBody(signedIn).token;
  };

  const status = (id: string, token: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/students/${id}/enrollment-status`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    vi.stubEnv('PRIVACY_NOTICE_VERSION', '2026-1');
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

    ({ id: studentId } = await seedStudent(database));
    const item = await seedRequirement(database, 'BIRTH_CERT');
    await seedStudentRequirement(database, studentId, item, 'rejected');
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('tells the registrar what is missing', async () => {
    const registrar = await signIn('registrar');

    const response = await status(studentId, registrar).expect(200);
    expect(response.body).toEqual({
      cleared: false,
      missing: ['requirement:BIRTH_CERT', 'consent'],
      requirements: [{ code: 'BIRTH_CERT', name: 'Name of BIRTH_CERT', status: 'rejected' }],
      consent: { requiredVersion: '2026-1', givenVersion: null },
    });

    await status(missingId, registrar).expect(404);
  });

  it.each(['admin', 'teacher', 'student', 'applicant'] as const)(
    'refuses the %s role',
    async (role) => {
      await status(studentId, await signIn(role)).expect(403);
    },
  );
});
