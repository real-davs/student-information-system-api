// Usage: pnpm build && pnpm openapi:export [path]
// Writes the OpenAPI document to a file (openapi.json). Needs no database: the app is
// built but never started.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { writeFile } from 'node:fs/promises';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { createOpenApiDocument } from '../openapi/openapi.js';

const [path = 'openapi.json', ...extra] = process.argv.slice(2);

if (extra.length > 0 || path.startsWith('-')) {
  console.error('Usage: pnpm openapi:export [path]');
  process.exit(1);
}

let app: NestExpressApplication | undefined;
try {
  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error'],
    abortOnError: false,
  });
  configureApp(app);

  await writeFile(path, `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`);
  console.log(`Wrote ${path}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app?.close();
}
