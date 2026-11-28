import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq } from "drizzle-orm";
import { User } from "./users.schema.js";
import type { Database } from "../database/database.js";
import { users } from "../database/schema.js";
import {
  hasChanges,
  normalizeEmail,
  rejectDuplicateEmail,
} from "../lib/utils.js";

const toUser = ({
  id,
  name,
  email,
  emailVerifiedAt,
}: typeof users.$inferSelect): User => ({
  id,
  name,
  email,
  emailVerifiedAt: emailVerifiedAt?.toISOString() ?? null,
});

type CreateUserInput = Pick<User, "name" | "email"> & {
  passwordHash: string;
  emailVerifiedAt?: Date | null;
};

type UpdateUserInput = Partial<Omit<CreateUserInput, "passwordHash">> & {
  id: string;
};

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async findAll(): Promise<User[]> {
    const rows = await this.database.select().from(users);

    return rows.map((user) => toUser(user));
  }

  async create({
    name,
    email,
    passwordHash,
    emailVerifiedAt = null,
  }: CreateUserInput): Promise<User> {
    const normalized = normalizeEmail(email);

    const [row] = await this.database
      .insert(users)
      .values({
        name,
        email: normalized,
        password: passwordHash,
        emailVerifiedAt,
      })
      .returning()
      .catch(rejectDuplicateEmail);

    return toUser(row);
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.database
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return row ? toUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.findRowByEmail(email);

    return row ? toUser(row) : null;
  }

  async update({ id, name, email }: UpdateUserInput): Promise<User | null> {
    const current = await this.findById(id);
    if (!current) return null;

    const normalized = email ? normalizeEmail(email) : undefined;
    const emailChanged =
      normalized !== undefined && normalized !== current.email;

    const changes = {
      name,
      email: normalized,
      ...(emailChanged && { emailVerifiedAt: null }),
    };
    if (!hasChanges(changes)) return current;

    const [row] = await this.database
      .update(users)
      .set(changes)
      .where(eq(users.id, id))
      .returning()
      .catch(rejectDuplicateEmail);

    return row ? toUser(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.database
      .delete(users)
      .where(eq(users.id, id))
      .returning({ id: users.id });

    return rows.length > 0;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.database
      .update(users)
      .set({ password: passwordHash })
      .where(eq(users.id, id));
  }

  /** For password sign-in only. */
  async findCredentials(
    email: string,
  ): Promise<{ user: User; password: string } | null> {
    const row = await this.findRowByEmail(email);

    return row ? { user: toUser(row), password: row.password } : null;
  }

  /** Only if `email` is still the user's address: a link sent to an old one verifies nothing. */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    // One conditional update, so the address can't change between a read and the write.
    const rows = await this.database
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.email, normalizeEmail(email))))
      .returning({ id: users.id });

    return rows.length > 0;
  }

  private async findRowByEmail(email: string) {
    const [row] = await this.database
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)))
      .limit(1);

    return row;
  }
}
