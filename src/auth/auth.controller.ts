import {
  Authenticate,
  CurrentSession,
  EmailVerificationService,
  Public,
  type SessionRecord,
  SessionService,
} from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { hours, minutes, SkipThrottle, Throttle } from '@nestjs/throttler';
import { fullName } from '../lib/utils.js';
import { ApiConflict, ApiValidationError } from '../openapi/responses.js';
import { type User, user as userSchema } from '../users/entities/user.entity.js';
import { DEACTIVATED } from './auth.provider.js';
import {
  type SigninDto,
  signinSchema,
  type SignInResponse,
  signInResponseSchema,
  type SignupDto,
  signupSchema,
} from './auth.schema.js';
import { CredentialsService } from './credentials/credentials.service.js';

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly sessionsService: SessionService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  @SkipThrottle({ account: true })
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @ApiCreatedResponse({ standardSchema: userSchema })
  @ApiConflict()
  @ApiValidationError()
  @Post('sign-up')
  async signUp(@Body({ schema: signupSchema }) body: SignupDto): Promise<User> {
    const { email, password, ...nameParts } = body;
    const user = await this.credentialsService.register(fullName(nameParts), email, password);

    // The link in this email proves the customer owns the address.
    await this.emailVerificationService.send(user);

    return user;
  }

  @Throttle({
    default: { limit: 30, ttl: minutes(15) },
    account: { limit: 5, ttl: minutes(15) },
  })
  @ApiOkResponse({ standardSchema: signInResponseSchema })
  @ApiForbiddenResponse({ description: DEACTIVATED })
  @ApiValidationError()
  @ApiUnauthorizedResponse({ description: 'Invalid email or password.' })
  @Post('sign-in')
  @HttpCode(200)
  async signIn(@Body({ schema: signinSchema }) body: SigninDto): Promise<SignInResponse> {
    const user = await this.credentialsService.verify(body.email, body.password);

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    // Only after the password matched, so it tells a stranger nothing.
    if (user.deactivatedAt) {
      throw new ForbiddenException(DEACTIVATED);
    }

    const { token, session } = await this.sessionsService.create(user.id);

    return { token, expiresAt: session.expiresAt.toISOString(), user };
  }

  @Authenticate()
  @ApiBearerAuth()
  @ApiNoContentResponse()
  @Post('logout')
  @Can.Anyone()
  @HttpCode(204)
  async logout(@CurrentSession() session: SessionRecord) {
    await this.sessionsService.revoke(session.id, { userId: session.userId });
  }
}
