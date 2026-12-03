import type { INestApplication } from '@nestjs/common';
import type { core } from 'zod';
import { ConfigService } from '@nestjs/config';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
  type StandardSchemaConverter,
} from '@nestjs/swagger';
import { createSchema } from 'zod-openapi';
import { completeOperations } from './complete-operations.js';

const isZodSchema = (schema: unknown): schema is core.$ZodType =>
  typeof schema === 'object' && schema !== null && '_zod' in schema;

/**
 * Converts Zod schemas to OpenAPI schemas for `@nestjs/swagger`.
 * Returns `undefined` for non-Zod schemas so Swagger falls back to its default.
 */
export const zodSchemaConverter: StandardSchemaConverter = (schema, { schemaType }) => {
  if (!isZodSchema(schema)) return undefined;

  const converted = createSchema(schema, { io: schemaType });
  return { schema: converted.schema, components: converted.components };
};

/** The OpenAPI document for every route, built from the app's configuration. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = app.get(ConfigService);

  const document = new DocumentBuilder()
    .setTitle(config.getOrThrow<string>('app.name'))
    .setVersion(config.getOrThrow<string>('api.version'))
    // Tokens are random session ids, not the JWTs Swagger assumes by default.
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'opaque' })
    .build();

  const openApi = SwaggerModule.createDocument(app, document, {
    standardSchemaConverter: zodSchemaConverter,
  });
  completeOperations(openApi);

  return openApi;
}

/**
 * Builds the OpenAPI document and serves the Swagger UI.
 */
export function setupOpenApi(app: INestApplication): void {
  const prefix = app.get(ConfigService).getOrThrow<string>('api.prefix');

  SwaggerModule.setup(prefix, app, () => createOpenApiDocument(app));
}
