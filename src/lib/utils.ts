import { ConflictException } from "@nestjs/common";

export const normalizeEmail = (email: string) =>
  email.trim().normalize("NFC").toLowerCase();

/** Postgres unique_violation. Drizzle puts the driver's error in `cause`. */
const isUniqueViolation = (error: unknown): boolean => {
  for (
    let current = error as { code?: unknown; cause?: unknown } | null;
    current;
    current = current.cause as typeof current
  ) {
    if (current.code === "23505") return true;
  }
  return false;
};

// The email is the only unique column a caller supplies.
export const rejectDuplicateEmail = (error: unknown): never => {
  if (isUniqueViolation(error)) {
    throw new ConflictException("Email is already registered.");
  }
  throw error;
};

/** Drizzle throws "No values to set" when every value in an update is undefined. */
export const hasChanges = (changes: Record<string, unknown>): boolean =>
  Object.values(changes).some((value) => value !== undefined);
