import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  type SessionRecord,
  SessionService,
} from "@nestjs/authentication";
import { type ExecutionContext, Injectable } from "@nestjs/common";
import { UsersRepository } from "../users/users.repository.js";
import type { User } from "../users/users.schema.js";

@Injectable()
export class AuthProvider extends AuthenticationProvider<User, SessionRecord> {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly sessions: SessionService,
    registry: AuthenticationRegistry,
  ) {
    super();

    // Adds this provider to the chain the guard runs for every request.
    registry.registerProvider(this);
  }

  async authenticate(context: ExecutionContext) {
    const [scheme, token] =
      this.header(context, "authorization")?.split(" ") ?? [];

    // No bearer token means no credentials. The guard answers 401 if the route needs them.
    if (scheme?.toLowerCase() !== "bearer") return null;

    const session = await this.sessions.validate(token);

    if (!session) {
      throw new AuthenticationError("Invalid or expired token", {
        challenge: "Bearer",
      });
    }

    const user = await this.usersRepository.findById(session.userId);

    if (!user) {
      await this.sessions.revoke(session.id, { userId: session.userId });
      throw new AuthenticationError("Invalid or Expired token", {
        challenge: "Bearer",
      });
    }

    return { user, session };
  }

  override challenge() {
    return "Bearer";
  }
}
