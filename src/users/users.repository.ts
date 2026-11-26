import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { User } from "./users.schema.js";
import { type Db, DB } from "../prisma/prisma.module.js";
import { normalizeEmail, toUser } from "../lib/utils.js";

type CreateUserInput = Pick<User, "name" | "email"> & {
  passwordHash: string;
  emailVerifiedAt?: Date | null;
};

type UpdateUserInput = Partial<Omit<CreateUserInput, "passwordHash">> & {
  id: string;
};

@Injectable()
export class UsersRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findAll(): Promise<User[]> {
    const rows = await this.db.orm.public.User.all();

    return rows.map((user) => toUser(user));
  }

  async create({
    name,
    email,
    passwordHash,
    emailVerifiedAt = null,
  }: CreateUserInput): Promise<User> {
    const normalized = normalizeEmail(email);

    const row = await this.db.orm.public.User.create({
      name,
      email: normalized,
      password: passwordHash,
      emailVerifiedAt,
    }).catch(rejectDuplicateEmail);

    return toUser(row);
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.db.orm.public.User.whereUnique({
      id,
    }).first();

    return row ? toUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = normalizeEmail(email);

    const row = await this.db.orm.public.User.whereUnique({
      email: normalized,
    }).first();

    return row ? toUser(row) : null;
  }

  /** For password sign-in only. */
  async findCredentials(
    email: string,
  ): Promise<{ user: User; password: string } | null> {
    const normalized = normalizeEmail(email);

    const row = await this.db.orm.public.User.whereUnique({
      email: normalized,
    }).first();

    return row ? { user: toUser(row), password: row.password } : null;
  }

  async update({ id, name, email }: UpdateUserInput): Promise<User | null> {
    const current = await this.findById(id);
    if (!current) return null;

    const normalized = email ? normalizeEmail(email) : undefined;
    const emailChanged =
      normalized !== undefined && normalized !== current.email;

    const row = await this.db.orm.public.User.whereUnique({ id })
      .update({
        name,
        email: normalized,
        ...(emailChanged && { emailVerifiedAt: null }),
      })
      .catch(rejectDuplicateEmail);

    return row ? toUser(row) : null;
  }

  async delete(id: string) {
    const row = await this.db.orm.public.User.whereUnique({ id }).delete();

    return row !== null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.orm.public.User.whereUnique({ id }).update({
      password: passwordHash,
    });
  }

  /** Only if `email` is still the user's address: a link sent to an old one verifies nothing. */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    // One conditional update, so the address can't change between a read and the write.
    const row = await this.db.orm.public.User.where({
      id,
      email: normalizeEmail(email),
    }).update({ emailVerifiedAt: new Date() });

    return row !== null;
  }
}

// The email is the only unique column a caller supplies.
const rejectDuplicateEmail = (error: unknown): never => {
  // Postgres unique_violation. Prisma's helper for this isn't exported by @prisma/orm-postgres.
  if ((error as { sqlState?: unknown } | null)?.sqlState === "23505") {
    throw new ConflictException("Email is already registered.");
  }
  throw error;
};
