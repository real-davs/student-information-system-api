import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { setupOpenApi } from './openapi/openapi.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableShutdownHooks();
  configureApp(app);

  if (process.env['NODE_ENV'] !== 'production') {
    setupOpenApi(app);
  }

  await app.listen(process.env['PORT'] ?? 3000);
}
await bootstrap();
