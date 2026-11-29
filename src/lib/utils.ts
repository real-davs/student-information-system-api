import { ConflictException } from "@nestjs/common";

export const normalizeEmail = (email: string) =>
  email.trim().normalize("NFC").toLowerCase();

/** The driver's error, which Drizzle puts in `cause`, if it has one of `codes`. */
const sqliteError = (
  error: unknown,
  codes: number[],
): { message: string } | null => {
  for (
    let current = error as { errcode?: unknown; cause?: unknown } | null;
    current;
    current = current.cause as typeof current
  ) {
    if (codes.includes(current.errcode as number)) {
      return current as { message: string };
    }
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
