import { Models } from "../prisma/contract.js";
import { User } from "../users/users.schema.js";

export const normalizeEmail = (email: string) =>
  email.trim().normalize("NFC").toLowerCase();

export const toUser = ({
  id,
  name,
  email,
  emailVerifiedAt,
}: Models.public_User): User => ({
  id,
  name,
  email,
  emailVerifiedAt: emailVerifiedAt?.toISOString() ?? null,
});
