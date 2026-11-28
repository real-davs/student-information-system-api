import { ConflictException } from "@nestjs/common";

export const normalizeEmail = (email: string) =>
  email.trim().normalize("NFC").toLowerCase();

// The email is the only unique column a caller supplies.
export const rejectDuplicateEmail = (error: unknown): never => {
  // Postgres unique_violation. Prisma's helper for this isn't exported by @prisma/orm-postgres.
  if ((error as { sqlState?: unknown } | null)?.sqlState === "23505") {
    throw new ConflictException("Email is already registered.");
  }
  throw error;
};
