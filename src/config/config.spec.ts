import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import apiConfig from "./api.js";
import appConfig from "./app.js";
import databaseConfig from "./database.js";
import storageConfig from "./storage.js";

const KEYS = [
  "API_PREFIX",
  "API_VERSION",
  "APP_URL",
  "STORAGE_DRIVER",
  "STORAGE_ROOT",
  "STORAGE_SIGNING_KEY",
  "DATABASE_URL",
  "DATABASE_PATH",
];

describe("config", () => {
  beforeEach(() => {
    // Start from an environment without any of these variables set
    for (const key of KEYS) vi.stubEnv(key, undefined as unknown as string);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the defaults when the environment is empty", () => {
    expect(apiConfig()).toEqual({ prefix: "api", version: "1" });
    expect(appConfig()).toMatchObject({ url: "http://localhost:3000" });
    expect(storageConfig()).toMatchObject({ driver: "local", root: "storage" });
  });

  it("reads the api prefix and version from the environment", () => {
    vi.stubEnv("API_PREFIX", "v-api");
    vi.stubEnv("API_VERSION", "2");

    expect(apiConfig()).toEqual({ prefix: "v-api", version: "2" });
  });

  it("reads the app url and storage settings from the environment", () => {
    vi.stubEnv("APP_URL", "https://sis.example.com");
    vi.stubEnv("STORAGE_DRIVER", "s3");
    vi.stubEnv("STORAGE_ROOT", "/data/files");
    vi.stubEnv("STORAGE_SIGNING_KEY", "k".repeat(32));

    expect(appConfig()).toMatchObject({ url: "https://sis.example.com" });
    expect(storageConfig()).toMatchObject({
      driver: "s3",
      root: "/data/files",
      signingKey: "k".repeat(32),
    });
  });

  it("reads the database url from the environment", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://db/test");

    expect(databaseConfig()).toMatchObject({ url: "postgresql://db/test" });
  });

  it("keeps the SQLite file in src/database by default", () => {
    expect(databaseConfig()).toMatchObject({ path: "src/database/sis.db" });
  });

  it("reads the database path from the environment", () => {
    vi.stubEnv("DATABASE_PATH", "/data/sis.db");

    expect(databaseConfig()).toMatchObject({ path: "/data/sis.db" });
  });
});
