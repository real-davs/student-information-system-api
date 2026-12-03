import { PasswordResetService, Public } from '@nestjs/authentication';
import { BadRequestException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse, ApiBadRequestResponse } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { ApiValidationError } from '../../openapi/responses.js';
import { accountEmail } from '../account-email.js';
import {
  emailSchema,
  type ResetPasswordDto,
  type EmailDto,
  resetPasswordSchema,
  type PasswordResetResponse,
  passwordResetResponseSchema,
} from '../auth.schema.js';

@Public()
@Controller('auth')
export class PasswordResetController {
  constructor(private readonly passwordResetService: PasswordResetService) {}

  // The same answer, as fast, whether or not the address has an account:
  // request() returns before it looks the address up.
  @Throttle({
    default: { limit: 10, ttl: minutes(15) },
    // Per address, from any IP address.
    account: { limit: 3, ttl: minutes(15), getTracker: accountEmail },
  })
  @ApiAcceptedResponse()
  @ApiValidationError()
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body({ schema: emailSchema }) body: EmailDto) {
    this.passwordResetService.request(body.email);
  }

  // Called by the page the link opens, with the token from its URL and the new password.
  @ApiOkResponse({ standardSchema: passwordResetResponseSchema })
  @ApiValidationError()
  @ApiBadRequestResponse({ description: 'The link is invalid or has expired.' })
  @Post('password/reset')
  @HttpCode(200)
  async reset(
    @Body({ schema: resetPasswordSchema }) body: ResetPasswordDto,
  ): Promise<PasswordResetResponse> {
    const result = await this.passwordResetService.reset(body.token, body.password);
    if (!result) {
      throw new BadRequestException('Invalid or expired link');
    }
    return { reset: true };
  }
}
