import {
  StandardSchemaValidationPipe,
  UnprocessableEntityException,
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
      .then(() => expect.fail("expected a 422"))
      .catch((error: unknown) => {
        expect(error).toBeInstanceOf(UnprocessableEntityException);
        return (error as UnprocessableEntityException).getResponse();
      });

  it("lists each error with its field path", async () => {
    const schema = z.object({
      password: z.string().min(8, "Too short"),
      address: z.object({ city: z.string("Required") }),
    });

    await expect(
      rejection(schema, { password: "short", address: {} }),
    ).resolves.toEqual({
      message: "Validation failed",
      errors: [
        { path: "password", message: "Too short" },
        { path: "address.city", message: "Required" },
      ],
    });
  });

  it("gives an issue about the whole value no field path", async () => {
    const body = await rejection(z.object({}).strict(), { extra: 1 });

    expect(body).toMatchObject({
      errors: [{ path: expect.toBeOneOf([undefined, ""]) as unknown }],
    });
  });

  it("keeps every message for one field", async () => {
    const schema = z.object({
      name: z
        .string()
        .min(3, "Too short")
        .regex(/^[a-z]+$/, "Lowercase only"),
    });

    await expect(rejection(schema, { name: "A" })).resolves.toMatchObject({
      errors: [
        { path: "name", message: "Too short" },
        { path: "name", message: "Lowercase only" },
      ],
    });
  });
});
