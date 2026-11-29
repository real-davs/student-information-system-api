import {
  StandardSchemaValidationPipe,
  UnprocessableEntityException,
  VersioningType,
  type INestApplication,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import z from "zod";
import { configureApp } from "./app.setup.js";
import { defined } from "./lib/utils.js";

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
    useGlobalPipes: vi.fn<(pipe: StandardSchemaValidationPipe) => void>(),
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
    expect(app.useGlobalPipes).toHaveBeenCalledWith(
      expect.any(StandardSchemaValidationPipe),
    );
  });

  it("answers invalid input with a 422 that lists each error", async () => {
    configureApp(app as unknown as INestApplication);
    const pipe = defined(app.useGlobalPipes.mock.calls[0])[0];
    const schema = z.object({
      address: z.object({ city: z.string("Required") }),
    });

    const error: unknown = await pipe
      .transform({ address: {} }, { type: "body", schema })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error).toMatchObject({
      response: {
        message: "Validation failed",
        errors: [{ path: "address.city", message: "Required" }],
      },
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
