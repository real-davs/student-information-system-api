import { CurrentUser, EmailVerificationService, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { BadRequestException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiBadRequestResponse,
} from '@nestjs/swagger';
import { ruleCode } from '../../lib/enums/rule-code.js';
import { RuleViolation } from '../../lib/rule-violation.js';
import { ApiRuleViolations, ApiValidationError } from '../../openapi/responses.js';
import { type User } from '../../users/entities/user.entity.js';
import {
  type EmailVerificationResponse,
  emailVerificationResponseSchema,
  type VerifyEmailDto,
  verifyEmailSchema,
} from '../auth.schema.js';

@Controller('auth/email')
export class EmailVerificationController {
  constructor(private readonly emailVerificationService: EmailVerificationService) {}

  // Called by the page the link opens, which POSTs the token from its URL.
  @Public()
  @ApiOkResponse({ standardSchema: emailVerificationResponseSchema })
  @ApiValidationError()
  @ApiBadRequestResponse({ description: 'The link is invalid or has expired.' })
  @Post('verify')
  @HttpCode(200)
  async verify(
    @Body({ schema: verifyEmailSchema }) body: VerifyEmailDto,
  ): Promise<EmailVerificationResponse> {
    const verified = await this.emailVerificationService.verify(body.token);
    if (!verified) {
      throw new BadRequestException('Invalid or expired link');
    }
    return { email: verified.email, emailVerified: true };
  }

  // "Send the link again", to the signed-in customer's current address.
  @ApiBearerAuth()
  @ApiAcceptedResponse()
  @ApiRuleViolations(ruleCode.EmailAlreadyVerified)
  @Post('verification-notification')
  @Can.Anyone()
  @HttpCode(202)
  async resend(@CurrentUser() user: User) {
    if (user.emailVerifiedAt) {
      throw new RuleViolation(ruleCode.EmailAlreadyVerified, 'Email address already verified');
    }
    await this.emailVerificationService.send(user);
  }
}
