import { applyDecorators } from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import z from "zod";
import type { RuleCodeEnum } from "../lib/enums/rule-code.js";

/** The body of every validation 422 (see `validationException`). */
export const validationError = z
  .object({
    message: z.string(),
    errors: z.array(
      z.object({
        path: z
          .string()
          .describe('The field path ("address.city").')
          .optional(),
        message: z.string(),
      }),
    ),
  })
  .meta({ id: "ValidationError" });

/** Documents the 422 a route answers for invalid input. */
export const ApiValidationError = () =>
  ApiUnprocessableEntityResponse({ standardSchema: validationError });

/** Documents the rule codes a route's 409 can carry. */
export const ApiRuleViolations = (
  ...rules: [RuleCodeEnum, ...RuleCodeEnum[]]
) =>
  applyDecorators(
    ApiConflictResponse({
      description: "A business rule refused the request.",
      standardSchema: z.object({
        statusCode: z.literal(409),
        error: z.string(),
        message: z.string(),
        rule: z.enum(rules),
      }),
    }),
  );

/** A paginated list: `{ data, meta }`. */
export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    meta: z.object({
      page: z.int(),
      perPage: z.int(),
      total: z.int(),
      lastPage: z.int(),
    }),
  });
