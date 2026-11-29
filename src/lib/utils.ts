import { ConflictException } from "@nestjs/common";
import z from "zod";

/** For a value that must exist, such as the row an insert returns. */
export const defined = <T>(value: T | null | undefined): T => {
  if (value === undefined || value === null)
    throw new Error("Expected a value.");
  return value;
};

/** A partial update: a key left out or `undefined` isn't changed. */
export type Patch<T> = { [K in keyof T]?: T[K] | undefined };

export const normalizeEmail = (email: string) =>
  email.trim().normalize("NFC").toLowerCase();

/** The four name fields that sign-up and `POST /users` take. */
export const namePartsSchema = z.object({
  firstName: z.string().trim().min(1).max(255),
  middleName: z.string().trim().max(255).nullish(),
  lastName: z.string().trim().min(1).max(255),
  suffix: z.string().trim().max(10).nullish(),
});

export type NameParts = z.infer<typeof namePartsSchema>;

/** "Jose Protacio Rizal Jr.": first, middle, last, then the suffix. */
export const fullName = ({
  firstName,
  middleName,
  lastName,
  suffix,
}: NameParts): string =>
  [firstName, middleName, lastName, suffix]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

/** The driver's error, which Drizzle puts in `cause`, if it has one of `codes`. */
const sqliteError = (
  error: unknown,
  codes: number[],
): { message: string } | null => {
  let current = error;
  while (typeof current === "object" && current !== null) {
    if (
      "errcode" in current &&
      typeof current.errcode === "number" &&
      codes.includes(current.errcode) &&
      "message" in current &&
      typeof current.message === "string"
    ) {
      return { message: current.message };
    }
    current = "cause" in current ? current.cause : null;
  }
  return null;
};

/** SQLITE_CONSTRAINT_UNIQUE */
const UNIQUE = [2067];

/**
 * SQLITE_CONSTRAINT_FOREIGNKEY, and SQLITE_CONSTRAINT_TRIGGER, which is what
 * `on delete restrict` raises.
 */
const FOREIGN_KEY = [787, 1811];

/** Whether the error is a unique violation, on `column` when one is given. */
export const isUniqueViolation = (error: unknown, column?: string): boolean => {
  const found = sqliteError(error, UNIQUE);

  return found !== null && (!column || found.message.includes(column));
};

// For tables where the email is the only other unique column a caller supplies.
export const rejectDuplicateEmail = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException("Email is already registered.");
  }
  throw error;
};

/** For a delete that other records still point at. */
export const rejectReferenced =
  (message: string) =>
  (error: unknown): never => {
    // The code alone also covers triggers of our own.
    if (
      sqliteError(error, FOREIGN_KEY)?.message.includes(
        "FOREIGN KEY constraint failed",
      )
    ) {
      throw new ConflictException(message);
    }
    throw error;
  };

/** Drizzle throws "No values to set" when every value in an update is undefined. */
export const hasChanges = (changes: Record<string, unknown>): boolean =>
  Object.values(changes).some((value) => value !== undefined);
