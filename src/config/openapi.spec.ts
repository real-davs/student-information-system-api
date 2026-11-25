import { describe, expect, it } from "vitest";
import { z } from "zod";
import { zodSchemaConverter } from "./openapi.js";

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
