import type { OpenAPIObject } from '@nestjs/swagger';
import { PLAIN_CONFLICT, UPLOAD } from './responses.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;

/** The component `errorResponse` registers through the decorators that name it. */
const ERROR = { $ref: '#/components/schemas/ErrorResponse' };

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

const DESCRIPTIONS = {
  400: 'The request is malformed.',
  401: 'The token is missing, invalid or expired.',
  403: 'The account may not do this.',
  404: 'The record was not found.',
  409: 'The request conflicts with an existing record.',
  429: 'Too many requests.',
};

/**
 * Adds what decorators can't: the errors that follow from a route's shape, the shared
 * body of every error that declares none, and the `file` field of uploads.
 * What a route declares itself stays.
 */
export function completeOperations(document: OpenAPIObject): void {
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation) continue;

      addUpload(operation);
      addErrors(operation, path);
    }
  }
}

/** Reads an `@ApiExtension()` used as a marker, and leaves it out of the document. */
const takeMarker = (operation: Operation, key: string): unknown => {
  const value: unknown = Reflect.get(operation, key);
  Reflect.deleteProperty(operation, key);
  return value;
};

function addUpload(operation: Operation): void {
  const description = takeMarker(operation, UPLOAD);
  if (typeof description !== 'string') return;

  const { requestBody } = operation;
  const fields =
    requestBody && 'content' in requestBody
      ? requestBody.content['multipart/form-data']?.schema
      : undefined;
  const { properties = {}, required = [] } = fields && !('$ref' in fields) ? fields : {};

  operation.requestBody = {
    required: true,
    content: {
      'multipart/form-data': {
        schema: {
          type: 'object',
          properties: {
            ...properties,
            file: { type: 'string', format: 'binary', description },
          },
          required: [...required, 'file'],
        },
      },
    },
  };
}

function addErrors(operation: Operation, path: string): void {
  const { responses } = operation;
  const add = (status: keyof typeof DESCRIPTIONS) => {
    responses[status] ??= { description: DESCRIPTIONS[status] };
  };

  if (operation.requestBody) add(400);
  if (operation.security?.length) {
    add(401);
    add(403);
  }
  if (path.includes('{')) add(404);
  add(429);

  if (takeMarker(operation, PLAIN_CONFLICT) === true) {
    const conflict = responses['409'];
    const rules =
      conflict && 'content' in conflict ? conflict.content?.['application/json'] : undefined;
    if (rules?.schema) rules.schema = { anyOf: [rules.schema, ERROR] };
    else add(409);
  }

  for (const [status, response] of Object.entries(responses)) {
    if (response && status.startsWith('4') && !('$ref' in response)) {
      response.content ??= { 'application/json': { schema: ERROR } };
    }
  }
}
