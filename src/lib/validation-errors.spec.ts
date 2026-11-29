import {
  BadRequestException,
  StandardSchemaValidationPipe,
} from "@nestjs/common";
import z from "zod";
import { validationException } from "./validation-errors.js";

describe("validationException", () => {
  const pipe = new StandardSchemaValidationPipe({
    exceptionFactory: validationException,
  });

  const rejection = (schema: z.ZodType, value: unknown) =>
    pipe
      .transform(value, { type: "body", schema } as never)
      .then(() => expect.fail("expected a 400"))
      .catch((error: unknown) => {
        expect(error).toBeInstanceOf(BadRequestException);
        return (error as BadRequestException).getResponse();
      });

  it("keeps the flat message list and adds errors by field path", async () => {
    const schema = z.object({
      password: z.string().min(8, "Too short"),
      address: z.object({ city: z.string("Required") }),
    });

    await expect(
      rejection(schema, { password: "short", address: {} }),
    ).resolves.toEqual({
      statusCode: 400,
      error: "Bad Request",
      message: ["password: Too short", "address.city: Required"],
      errors: { password: ["Too short"], "address.city": ["Required"] },
    });
  });

  it('puts an issue about the whole value under ""', async () => {
    const body = await rejection(z.object({}).strict(), { extra: 1 });

    expect(body).toMatchObject({ errors: { "": [expect.any(String)] } });
  });

  it("groups several messages for one field", async () => {
    const schema = z.object({
      name: z
        .string()
        .min(3, "Too short")
        .regex(/^[a-z]+$/, "Lowercase only"),
    });

    await expect(rejection(schema, { name: "A" })).resolves.toMatchObject({
      errors: { name: ["Too short", "Lowercase only"] },
    });
  });
});
