import { INestApplication } from "@nestjs/common";
import {
  DocumentBuilder,
  SwaggerModule,
  type StandardSchemaConverter,
} from "@nestjs/swagger";
import type { core } from "zod";
import { createSchema } from "zod-openapi";
import { API_PREFIX, API_VERSION } from "./api.js";

const isZodSchema = (schema: unknown): schema is core.$ZodType =>
  typeof schema === "object" && schema !== null && "_zod" in schema;

/**
 * Converts Zod schemas to OpenAPI schemas for `@nestjs/swagger`.
 * Returns `undefined` for non-Zod schemas so Swagger falls back to its default.
 */
export const zodSchemaConverter: StandardSchemaConverter = (
  schema,
  { schemaType },
) => {
  if (!isZodSchema(schema)) return undefined;

  const converted = createSchema(schema, { io: schemaType });
  return { schema: converted.schema, components: converted.components };
};

/**
 * Builds the OpenAPI document and serves the Swagger UI.
 */
export function setupOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle("Student Information System API")
    .setVersion(API_VERSION)
    .build();

  const documentFactory = () =>
    SwaggerModule.createDocument(app, config, {
      standardSchemaConverter: zodSchemaConverter,
    });

  SwaggerModule.setup(API_PREFIX, app, documentFactory);
}
