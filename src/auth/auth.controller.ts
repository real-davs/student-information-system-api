import {
  Authenticate,
  CurrentSession,
  EmailVerificationService,
  Public,
  type SessionRecord,
  SessionService,
} from "@nestjs/authentication";
import { CredentialsService } from "./credentials/credentials.service.js";
import {
  Body,
  Controller,
  HttpCode,
  Post,
  UnauthorizedException,
} from "@nestjs/common";
import {
  type SigninDto,
  signinSchema,
  type SignupDto,
  signupSchema,
} from "./auth.schema.js";
import { User } from "../users/users.schema.js";
import { hours, minutes, SkipThrottle, Throttle } from "@nestjs/throttler";

@Public()
@Controller("auth")
export class AuthController {
  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly sessionsService: SessionService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  @SkipThrottle({ account: true })
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @Post("sign-up")
  async signUp(@Body({ schema: signupSchema }) body: SignupDto): Promise<User> {
    const user = await this.credentialsService.register(
      body.name,
      body.email,
      body.password,
    );

    // The link in this email proves the customer owns the address.
    await this.emailVerificationService.send(user);

    return user;
  }

  @Throttle({
    default: { limit: 30, ttl: minutes(15) },
    account: { limit: 5, ttl: minutes(15) },
  })
  @Post("sign-in")
  @HttpCode(200)
  async signIn(@Body({ schema: signinSchema }) body: SigninDto) {
    const user = await this.credentialsService.verify(
      body.email,
      body.password,
    );

    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const { token, session } = await this.sessionsService.create(user.id, {
      metadata: { app: body.app },
    });

    return { token, expiresAt: session.expiresAt.toISOString(), user };
  }

  @Authenticate()
  @Post("logout")
  @HttpCode(204)
  async logout(@CurrentSession() session: SessionRecord) {
    await this.sessionsService.revoke(session.id, { userId: session.userId });
  }
}
