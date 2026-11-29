import { applyDecorators } from "@nestjs/common";
import { ApiBadRequestResponse, ApiConflictResponse } from "@nestjs/swagger";
import z from "zod";
import type { RuleCodeEnum } from "../lib/enums/rule-code.js";

/** The body of every 400 (see `validationException`). */
export const validationError = z
  .object({
    statusCode: z.literal(400),
    error: z.string(),
    message: z.array(z.string()),
    errors: z
      .record(z.string(), z.array(z.string()))
      .describe(
        'Messages by field path ("address.city"); "" is the whole value.',
      )
      .optional(),
  })
  .meta({ id: "ValidationError" });

/** Documents the 400 a route answers for invalid input. */
export const ApiValidationError = () =>
  ApiBadRequestResponse({ standardSchema: validationError });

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
