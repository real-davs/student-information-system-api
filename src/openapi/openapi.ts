import { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  DocumentBuilder,
  SwaggerModule,
  type StandardSchemaConverter,
} from "@nestjs/swagger";
import type { core } from "zod";
import { createSchema } from "zod-openapi";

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
  const config = app.get(ConfigService);
  const prefix = config.getOrThrow<string>("api.prefix");
  const version = config.getOrThrow<string>("api.version");

  const document = new DocumentBuilder()
    .setTitle(config.getOrThrow<string>("app.name"))
    .setVersion(version)
    .build();

  const documentFactory = () =>
    SwaggerModule.createDocument(app, document, {
      standardSchemaConverter: zodSchemaConverter,
    });

  SwaggerModule.setup(prefix, app, documentFactory);
}
