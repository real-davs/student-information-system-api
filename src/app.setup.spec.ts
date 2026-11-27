import { VersioningType, type INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { configureApp } from "./app.setup.js";

describe("configureApp", () => {
  const values: Record<string, string> = {
    "api.prefix": "api",
    "api.version": "1",
  };
  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (!(key in values)) throw new Error(`Missing config ${key}`);
      return values[key];
    }),
  };
  const app = {
    get: vi.fn(() => config),
    setGlobalPrefix: vi.fn(),
    enableVersioning: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("applies the prefix and URI versioning from the api config", () => {
    configureApp(app as unknown as INestApplication);

    expect(app.get).toHaveBeenCalledWith(ConfigService);
    expect(app.setGlobalPrefix).toHaveBeenCalledWith("api");
    expect(app.enableVersioning).toHaveBeenCalledWith({
      type: VersioningType.URI,
      defaultVersion: "1",
    });
  });

  it("fails when the api config is missing", () => {
    config.getOrThrow.mockImplementationOnce(() => {
      throw new Error("Missing config api.prefix");
    });

    expect(() => configureApp(app as unknown as INestApplication)).toThrow(
      "Missing config api.prefix",
    );
    expect(app.setGlobalPrefix).not.toHaveBeenCalled();
  });
});
