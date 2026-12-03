import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { defined } from '../src/lib/utils.js';
import { createOpenApiDocument } from '../src/openapi/openapi.js';
import { readRouteRules } from './helpers/rule-codes.js';

const PUBLIC = new Set([
  'GET /api/v1/health',
  'GET /api/v1/files',
  'POST /api/v1/auth/sign-up',
  'POST /api/v1/auth/sign-in',
  'POST /api/v1/auth/email/verify',
  'POST /api/v1/auth/password/forgot',
  'POST /api/v1/auth/password/reset',
]);

// Success responses that send no body.
const EMPTY = new Set([
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/email/verification-notification',
  'POST /api/v1/auth/password/forgot',
  'DELETE /api/v1/applicants/{id}',
  'DELETE /api/v1/applicants/{id}/force',
  'DELETE /api/v1/applications/{id}',
  'DELETE /api/v1/applications/{id}/force',
  'DELETE /api/v1/applications/{applicationId}/documents/{documentId}',
  'DELETE /api/v1/applications/{applicationId}/documents/{documentId}/force',
  'DELETE /api/v1/departments/{id}',
  'DELETE /api/v1/departments/{id}/force',
  'DELETE /api/v1/courses/{id}',
  'DELETE /api/v1/courses/{id}/force',
  'DELETE /api/v1/subjects/{id}',
  'DELETE /api/v1/subjects/{id}/force',
  'DELETE /api/v1/terms/{id}',
  'DELETE /api/v1/curricula/{id}',
  'DELETE /api/v1/curricula/{id}/subjects/{curriculumSubjectId}',
  'DELETE /api/v1/curricula/{id}/subjects/{curriculumSubjectId}/requisites/{requisiteId}',
  'DELETE /api/v1/teachers/{id}',
  'DELETE /api/v1/teachers/{id}/force',
  'DELETE /api/v1/requirements/{id}',
  'DELETE /api/v1/requirements/{id}/force',
  'DELETE /api/v1/sections/{id}',
  'DELETE /api/v1/sections/{id}/force',
  'DELETE /api/v1/sections/{sectionId}/announcements/{announcementId}',
]);

// Success responses that send a file instead of JSON.
const BINARY = new Set(['GET /api/v1/files']);

const LISTS = [
  'GET /api/v1/users',
  'GET /api/v1/applicants',
  'GET /api/v1/applications',
  'GET /api/v1/applications/{applicationId}/documents',
  'GET /api/v1/applications/{applicationId}/decisions',
  'GET /api/v1/audit-log',
  'GET /api/v1/departments',
  'GET /api/v1/courses',
  'GET /api/v1/subjects',
  'GET /api/v1/curricula',
  'GET /api/v1/teachers',
  'GET /api/v1/requirements',
  'GET /api/v1/sections',
  'GET /api/v1/sections/{sectionId}/announcements',
  'GET /api/v1/enrollments',
  'GET /api/v1/load-overrides',
  'GET /api/v1/students',
  'GET /api/v1/students/{studentId}/requirements',
  'GET /api/v1/students/me/announcements',
  'GET /api/v1/students/me/requirements',
];

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
type ResponseEntry = Operation['responses'][string];

describe('OpenAPI document (e2e)', () => {
  let app: NestExpressApplication;
  let document: OpenAPIObject;
  let operations: [string, Operation][];

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(AppModule, {
      logger: false,
    });
    configureApp(app);
    await app.init();

    document = createOpenApiDocument(app);
    operations = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.entries(item).map(([method, operation]): [string, Operation] => [
        `${method.toUpperCase()} ${path}`,
        operation as Operation,
      ]),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const success = (operation: Operation) =>
    Object.entries(operation.responses).filter(([status]) => status.startsWith('2'));

  const schemaOf = (response: ResponseEntry) =>
    response && 'content' in response ? response.content?.['application/json']?.schema : undefined;

  it('documents every route the app serves', () => {
    const { router } = app.getHttpAdapter().getInstance() as unknown as {
      router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    };
    const served = router.stack.flatMap(({ route }) =>
      route
        ? Object.keys(route.methods).map(
            (method) => `${method.toUpperCase()} ${route.path.replace(/:(\w+)/g, '{$1}')}`,
          )
        : [],
    );

    expect(served.length).toBeGreaterThan(0);
    expect(operations.map(([name]) => name).toSorted()).toEqual(served.toSorted());
  });

  it('documents a success response for every operation', () => {
    for (const [name, operation] of operations) {
      const responses = success(operation);
      expect(responses, name).toHaveLength(1);

      const schema = schemaOf(responses[0]?.[1]);
      if (BINARY.has(name)) {
        expect(responses[0]?.[1], name).toHaveProperty(['content', 'application/octet-stream']);
      } else if (EMPTY.has(name)) expect(schema, name).toBeUndefined();
      else expect(schema, name).toBeDefined();
    }
  });

  it('documents lists as pages of { data, meta }', () => {
    const byName = new Map(operations);

    for (const name of LISTS) {
      expect(schemaOf(success(defined(byName.get(name)))[0]?.[1]), name).toMatchObject({
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: { $ref: expect.any(String) as unknown },
          },
          meta: { type: 'object' },
        },
      });
    }
  });

  it('documents the rule codes of business-rule 409s', () => {
    const submit = new Map(operations).get('POST /api/v1/applications/{id}/submit');
    const conflict = JSON.stringify(submit?.responses?.['409']);

    expect(conflict).toContain('application-not-draft');
    expect(conflict).toContain('record-deactivated');
  });

  it('documents the errors that follow from each route, all with a body', () => {
    for (const [name, operation] of operations) {
      const expected = ['429'];
      if (operation.requestBody) expected.push('400');
      if (!PUBLIC.has(name)) expected.push('401', '403');
      if (name.includes('{')) expected.push('404');
      expect(Object.keys(operation.responses), name).toEqual(expect.arrayContaining(expected));

      for (const [status, response] of Object.entries(operation.responses)) {
        if (status.startsWith('4')) expect(schemaOf(response), `${name} ${status}`).toBeDefined();
      }
    }
  });

  it('documents the status of every exception a route can throw', () => {
    const STATUS: Record<string, string> = {
      BadRequestException: '400',
      UnauthorizedException: '401',
      ForbiddenException: '403',
      NotFoundException: '404',
      ConflictException: '409',
      UnprocessableEntityException: '422',
    };
    const byId = new Map(operations.map(([, operation]) => [operation.operationId, operation]));
    const routes = readRouteRules(join(import.meta.dirname, '../tsconfig.build.json'));
    const missing = routes.flatMap(({ name, exceptions }) =>
      [...exceptions]
        .filter((e) => !byId.get(`${name.replace('.', '_')}_v1`)?.responses[STATUS[e] ?? e])
        .map((e) => `${name} ${e}`),
    );

    expect(missing).toEqual([]);
  }, 60_000);

  it('documents both bodies of a 409 that can be plain or a rule violation', () => {
    const create = new Map(operations).get('POST /api/v1/courses');

    expect(schemaOf(create?.responses['409'])).toMatchObject({
      anyOf: [
        { properties: { rule: expect.anything() as unknown } },
        { $ref: '#/components/schemas/ErrorResponse' },
      ],
    });
    expect(JSON.stringify(document)).not.toContain('x-plain-conflict');
  });

  it('documents the file field of the upload routes, and only those', () => {
    const uploads = operations.flatMap(([name, { requestBody }]) => {
      const content = requestBody && 'content' in requestBody ? requestBody.content : {};
      if (!content['multipart/form-data']) return [];
      expect(Object.keys(content), name).toEqual(['multipart/form-data']);
      expect(content['multipart/form-data'].schema, name).toMatchObject({
        properties: { file: { type: 'string', format: 'binary' } },
        required: expect.arrayContaining(['file']) as unknown,
      });
      return [name];
    });

    expect(uploads.toSorted()).toEqual([
      'POST /api/v1/applications/{applicationId}/documents',
      'POST /api/v1/departments/{id}/logo',
      'POST /api/v1/students/{studentId}/requirements/{studentRequirementId}/uploads',
    ]);
  });

  it('resolves every schema reference', () => {
    const refs = [...JSON.stringify(document).matchAll(/"\$ref":"([^"]+)"/g)].map(([, ref]) =>
      defined(ref),
    );

    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      const name = ref.replace('#/components/schemas/', '');
      expect(document.components?.schemas, ref).toHaveProperty([name]);
    }
  });

  it('requires a bearer token on protected operations only', () => {
    expect(document.components?.securitySchemes).toHaveProperty('bearer');

    for (const [name, operation] of operations) {
      if (PUBLIC.has(name)) {
        expect(operation.security ?? [], name).toEqual([]);
      } else {
        expect(operation.security, name).toEqual([{ bearer: [] }]);
      }
    }
  });

  it('leaves the storage path out of documents', () => {
    expect(document.components?.schemas?.['ApplicationDocument']).toBeDefined();
    expect(document.components?.schemas?.['ApplicationDocument']).not.toHaveProperty(
      'properties.path',
    );
  });
});
