import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SwaggerModule } from "@nestjs/swagger";
import type { INestApplication } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { setupOpenApi, zodSchemaConverter } from "./openapi.js";

describe("zodSchemaConverter", () => {
  it("converts a Zod object to an OpenAPI schema", () => {
    const result = zodSchemaConverter(z.object({ name: z.string() }), {
      schemaType: "output",
    });

    expect(result?.schema).toMatchObject({
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    });
  });

  it("registers schemas with an id as components", () => {
    const result = zodSchemaConverter(
      z.object({ status: z.literal("ok") }).meta({ id: "Health" }),
      { schemaType: "output" },
    );

    expect(result?.schema).toEqual({ $ref: "#/components/schemas/Health" });
    expect(result?.components).toHaveProperty("Health");
  });

  it("returns undefined for non-Zod schemas", () => {
    expect(zodSchemaConverter({}, { schemaType: "input" })).toBeUndefined();
  });
});

describe("setupOpenApi", () => {
  const values: Record<string, string> = {
    "api.prefix": "api",
    "api.version": "1",
    "app.name": "Student Information System API",
  };
  const config = {
    getOrThrow: (key: string) => values[key],
  } as unknown as ConfigService;
  const app = { get: () => config } as unknown as INestApplication;

  it("serves the Swagger UI under the api prefix", () => {
    const setup = vi.spyOn(SwaggerModule, "setup").mockImplementation(() => {});

    setupOpenApi(app);

    expect(setup).toHaveBeenCalledWith("api", app, expect.any(Function));
    setup.mockRestore();
  });
});
