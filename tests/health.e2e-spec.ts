import { VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { API_PREFIX, API_VERSION } from "../src/config/api.js";
import { HealthModule } from "../src/health/health.module.js";

describe("Health (e2e)", () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    // main.ts bootstraps on import, so build the app here with the same prefix and versioning.
    app = await NestFactory.create<NestExpressApplication>(HealthModule, {
      logger: false,
    });
    app.setGlobalPrefix(API_PREFIX);
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: API_VERSION,
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /api/v1/health returns ok", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200)
      .expect({ status: "ok" });
  });
});
