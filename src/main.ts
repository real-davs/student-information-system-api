import { Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, API_VERSION } from "./config/api.js";
import { HealthModule } from "./health/health.module.js";

@Module({
  imports: [HealthModule],
  controllers: [],
  providers: [],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
