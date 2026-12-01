import { ConflictException, NotFoundException } from '@nestjs/common';
import z from 'zod';

/** For a value that must exist, such as the row an insert returns. */
export const defined = <T>(value: T | null | undefined): T => {
  if (value === undefined || value === null) throw new Error('Expected a value.');
  return value;
};

/** For a record the request names: a 404 with `message` when it's missing. */
export const found = <T>(value: T | null | undefined, message: string): T => {
  if (value === undefined || value === null) throw new NotFoundException(message);
  return value;
};

/** A partial update: a key left out or `undefined` isn't changed. */
export type Patch<T> = { [K in keyof T]?: T[K] | undefined };

export const normalizeEmail = (email: string) => email.trim().normalize('NFC').toLowerCase();

/** The four name fields that sign-up and `POST /users` take. */
export const namePartsSchema = z.object({
  firstName: z.string().trim().min(1).max(255),
  middleName: z.string().trim().max(255).nullish(),
  lastName: z.string().trim().min(1).max(255),
  suffix: z.string().trim().max(10).nullish(),
});

export type NameParts = z.infer<typeof namePartsSchema>;

/** "Jose Protacio Rizal Jr.": first, middle, last, then the suffix. */
export const fullName = ({ firstName, middleName, lastName, suffix }: NameParts): string =>
  [firstName, middleName, lastName, suffix]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');

/**
 * The PostgreSQL error, which Drizzle puts in `cause`, if it has one of `codes`.
 * node-postgres and PGlite both give the SQLSTATE `code` and the `constraint` name.
 */
const postgresError = (error: unknown, codes: string[]): { constraint: string | null } | null => {
  let current = error;
  while (typeof current === 'object' && current !== null) {
    if ('code' in current && typeof current.code === 'string' && codes.includes(current.code)) {
      return {
        constraint:
          'constraint' in current && typeof current.constraint === 'string'
            ? current.constraint
            : null,
      };
    }
    current = 'cause' in current ? current.cause : null;
  }
  return null;
};

/** unique_violation */
const UNIQUE = ['23505'];

/**
 * foreign_key_violation, and restrict_violation, which `on delete restrict` can
 * raise instead.
 */
const FOREIGN_KEY = ['23503', '23001'];

/**
 * Whether the error is a unique violation, of `constraint` when one is given.
 * A `.unique()` column's constraint is named `<table>_<column>_key`, such as
 * `users_email_key` (see the migration SQL).
 */
export const isUniqueViolation = (error: unknown, constraint?: string): boolean => {
  const violation = postgresError(error, UNIQUE);

  return violation !== null && (!constraint || violation.constraint === constraint);
};

// For tables where the email is the only other unique column a caller supplies.
export const rejectDuplicateEmail = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException('Email is already registered.');
  }
  throw error;
};

/** For a delete that other records still point at. */
export const rejectReferenced =
  (message: string) =>
  (error: unknown): never => {
    if (postgresError(error, FOREIGN_KEY)) {
      throw new ConflictException(message);
    }
    throw error;
  };

/** Drizzle throws "No values to set" when every value in an update is undefined. */
export const hasChanges = (changes: Record<string, unknown>): boolean =>
  Object.values(changes).some((value) => value !== undefined);
