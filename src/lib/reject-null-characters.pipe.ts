import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';
import { validationException } from './validation-errors.js';

type Path = (string | number)[];

/** The path of every string in `value` that holds a NUL character. */
const nullCharactersIn = (value: unknown, path: Path = []): Path[] => {
  if (typeof value === 'string') return value.includes('\u0000') ? [path] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => nullCharactersIn(item, [...path, index]));
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.entries(value).flatMap(([key, item]) => nullCharactersIn(item, [...path, key]));
  }
  return [];
};

/**
 * PostgreSQL can't store a NUL character in text or JSON, and refuses the whole
 * query. Input that holds one is a 422 here, before any query, instead of a 500.
 */
export class RejectNullCharactersPipe implements PipeTransform {
  transform(value: unknown, { type, data }: ArgumentMetadata): unknown {
    if (type === 'custom') return value;

    const found = nullCharactersIn(value, data ? [data] : []);
    if (found.length > 0) {
      throw validationException(
        found.map((path) => ({ path, message: 'Must not contain a NUL character' })),
      );
    }
    return value;
  }
}
