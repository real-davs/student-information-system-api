import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

describe('Protected routes (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(AppModule, {
      logger: false,
    });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['GET', '/api/v1/admissions/summary'],
    ['GET', '/api/v1/applicants'],
    ['POST', '/api/v1/applicants'],
    ['GET', '/api/v1/applications'],
    ['POST', '/api/v1/applications'],
    ['GET', '/api/v1/applications/00000000-0000-4000-8000-000000000000/documents'],
    ['POST', '/api/v1/applications/00000000-0000-4000-8000-000000000000/documents'],
    ['GET', '/api/v1/sections'],
    ['POST', '/api/v1/sections'],
    ['POST', '/api/v1/sections/00000000-0000-4000-8000-000000000000/assign-teacher'],
    ['GET', '/api/v1/sections/00000000-0000-4000-8000-000000000000/grades'],
    ['PUT', '/api/v1/sections/00000000-0000-4000-8000-000000000000/grades'],
    ['POST', '/api/v1/sections/00000000-0000-4000-8000-000000000000/grades/submit'],
    ['POST', '/api/v1/sections/00000000-0000-4000-8000-000000000000/grades/unlock'],
    ['GET', '/api/v1/sections/00000000-0000-4000-8000-000000000000/attendance'],
    ['GET', '/api/v1/sections/00000000-0000-4000-8000-000000000000/attendance/2026-09-01'],
    ['PUT', '/api/v1/sections/00000000-0000-4000-8000-000000000000/attendance/2026-09-01'],
    ['GET', '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements'],
    ['POST', '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements'],
    [
      'GET',
      '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements/00000000-0000-4000-8000-000000000000',
    ],
    [
      'PATCH',
      '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements/00000000-0000-4000-8000-000000000000',
    ],
    [
      'DELETE',
      '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements/00000000-0000-4000-8000-000000000000',
    ],
    [
      'POST',
      '/api/v1/sections/00000000-0000-4000-8000-000000000000/announcements/00000000-0000-4000-8000-000000000000/restore',
    ],
    ['GET', '/api/v1/students/me/schedule'],
    ['GET', '/api/v1/students/me/grades'],
    ['GET', '/api/v1/students/me/attendance'],
    ['GET', '/api/v1/students/me/requirements'],
    ['GET', '/api/v1/students/me/enrollment-status'],
    ['GET', '/api/v1/students/me/curriculum'],
    ['GET', '/api/v1/students/me/announcements'],
    ['GET', '/api/v1/enrollments'],
    ['POST', '/api/v1/enrollments'],
    ['POST', '/api/v1/enrollments/00000000-0000-4000-8000-000000000000/drop'],
    ['GET', '/api/v1/load-overrides'],
    ['POST', '/api/v1/load-overrides'],
    ['GET', '/api/v1/students/00000000-0000-4000-8000-000000000000/requirements'],
    ['POST', '/api/v1/students/00000000-0000-4000-8000-000000000000/requirements/sync'],
    ['GET', '/api/v1/students/00000000-0000-4000-8000-000000000000/enrollment-status'],
  ])('%s %s rejects requests without a session', async (method, path) => {
    const agent = request(app.getHttpServer());

    await agent[method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'](path).expect(
      401,
    );
  });
});
