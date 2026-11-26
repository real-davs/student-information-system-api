import { VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, API_VERSION } from "./config/api.js";
import { AppModule } from "./app.module.js";
import { setupOpenApi } from "./config/openapi.js";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableShutdownHooks();
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });

  if (process.env.NODE_ENV !== "production") {
    setupOpenApi(app);
  }

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
