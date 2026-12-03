import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiConsumes,
  ApiExtension,
  ApiPayloadTooLargeResponse,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import z from 'zod';
import type { FileKind } from '../files/file-kinds.js';
import type { RuleCodeEnum } from '../lib/enums/rule-code.js';

/** The body of every error but a validation 422 and a business-rule 409. */
export const errorResponse = z
  .object({
    statusCode: z.int(),
    message: z.string(),
    error: z.string().optional(),
    errorCode: z.string().describe('Why, for some errors.').optional(),
  })
  .meta({ id: 'ErrorResponse' });

/** Marks a route whose 409 can be a plain one. `completeOperations()` reads and removes it. */
export const PLAIN_CONFLICT = 'x-plain-conflict';

/**
 * Documents a 409 without a rule code: a duplicate, or a record still in use. A route
 * can also have `@ApiRuleViolations()`: its 409 then documents both bodies.
 */
export const ApiConflict = () => ApiExtension(PLAIN_CONFLICT, true);

/** The body of every validation 422 (see `validationException`). */
export const validationError = z
  .object({
    message: z.string(),
    errors: z.array(
      z.object({
        path: z.string().describe('The field path ("address.city").').optional(),
        message: z.string(),
      }),
    ),
  })
  .meta({ id: 'ValidationError' });

/** Documents the 422 a route answers for invalid input. */
export const ApiValidationError = () =>
  ApiUnprocessableEntityResponse({ standardSchema: validationError });

/** Documents the rule codes a route's 409 can carry. */
export const ApiRuleViolations = (...rules: [RuleCodeEnum, ...RuleCodeEnum[]]) =>
  applyDecorators(
    ApiConflictResponse({
      description: 'A business rule refused the request.',
      standardSchema: z.object({
        statusCode: z.literal(409),
        error: z.string(),
        message: z.string(),
        rule: z.enum(rules),
      }),
    }),
  );

/** What the `file` field of an upload route accepts. `completeOperations()` reads and removes it. */
export const UPLOAD = 'x-upload';

/** Documents a multipart upload: the `file` field, next to the route's `@Body()` fields. */
export const ApiUpload = ({ contentTypes, maxBytes }: FileKind) =>
  applyDecorators(
    ApiConsumes('multipart/form-data'),
    ApiExtension(UPLOAD, `${contentTypes.join(', ')}. At most ${maxBytes / 1024 / 1024} MB.`),
    ApiBadRequestResponse({
      description: 'The file is missing, or the form is malformed.',
      standardSchema: errorResponse,
    }),
    ApiPayloadTooLargeResponse({ description: 'The file is too large.' }),
    ApiUnsupportedMediaTypeResponse({ description: "The file's type isn't accepted." }),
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
