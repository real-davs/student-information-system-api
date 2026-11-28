import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
  type SessionRecord,
  type SessionStore,
} from "@nestjs/authentication";
import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, desc, eq, inArray, lt, lte } from "drizzle-orm";
import type { Database } from "../database/database.js";
import { emailTokens, sessions } from "../database/schema.js";

// Optional fields must come back absent, not null.
const toSession = ({
  mfa,
  metadata,
  ...session
}: typeof sessions.$inferSelect): SessionRecord => ({
  ...session,
  ...(mfa !== null && { mfa }),
  ...(metadata !== null && { metadata }),
});

const toEmailToken = ({
  fingerprint,
  ...token
}: typeof emailTokens.$inferSelect): EmailTokenRecord => ({
  ...token,
  ...(fingerprint !== null && { fingerprint }),
});

/**
 * Keeps sign-ins and emailed links in the database, so they survive a restart.
 * Each method's rule is documented on `SessionStore` and `EmailTokenStore`.
 */
@Injectable()
export class DrizzleAuthenticationStore
  implements SessionStore, EmailTokenStore
{
  /** Anyone can ask for a reset link, so the table needs a limit. */
  protected readonly maxPending: number = 10_000;

  constructor(
    @InjectDrizzle() private readonly database: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this, emailTokens: this });
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const [row] = await this.database
      .select()
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    return row ? toSession(row) : undefined;
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.database.insert(sessions).values(record);
    // The new session's own clock, so tests with a fake one agree.
    await this.database
      .delete(sessions)
      .where(lte(sessions.expiresAt, record.lastActiveAt));
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    // One conditional update: it can't bring back a signed-out session.
    await this.database
      .update(sessions)
      .set({ lastActiveAt })
      .where(and(eq(sessions.id, id), lt(sessions.lastActiveAt, lastActiveAt)));
  }

  async deleteSession(id: string): Promise<boolean> {
    const rows = await this.database
      .delete(sessions)
      .where(eq(sessions.id, id))
      .returning({ id: sessions.id });

    return rows.length > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.database
      .select()
      .from(sessions)
      .where(eq(sessions.userId, userId));

    return rows.map((row) => toSession(row));
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.database.delete(sessions).where(eq(sessions.userId, userId));
  }

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.database.insert(emailTokens).values(record);
    await this.database
      .delete(emailTokens)
      .where(lte(emailTokens.expiresAt, record.createdAt));

    // Past the limit, the tokens that expire first go.
    const overflow = this.database
      .select({ id: emailTokens.id })
      .from(emailTokens)
      .orderBy(desc(emailTokens.expiresAt))
      .limit(-1)
      .offset(this.maxPending);

    await this.database
      .delete(emailTokens)
      .where(inArray(emailTokens.id, overflow));
  }

  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    // One delete that returns the row: a link works only once.
    const [row] = await this.database
      .delete(emailTokens)
      .where(and(eq(emailTokens.id, id), eq(emailTokens.purpose, purpose)))
      .returning();

    return row ? toEmailToken(row) : undefined;
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.database
      .delete(emailTokens)
      .where(
        and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose)),
      );
  }
}
