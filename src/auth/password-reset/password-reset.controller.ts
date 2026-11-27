import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from "@nestjs/common";
import { PasswordResetService, Public } from "@nestjs/authentication";
import {
  emailSchema,
  type ResetPasswordDto,
  type EmailDto,
  resetPasswordSchema,
} from "../auth.schema.js";
import { accountEmail } from "../account-email.js";
import { minutes, Throttle } from "@nestjs/throttler";

@Public()
@Controller("auth")
export class PasswordResetController {
  constructor(private readonly passwordResetService: PasswordResetService) {}

  // The same answer, as fast, whether or not the address has an account:
  // request() returns before it looks the address up.
  @Throttle({
    default: { limit: 10, ttl: minutes(15) },
    // Per address, from any IP address.
    account: { limit: 3, ttl: minutes(15), getTracker: accountEmail },
  })
  @Post("password/forgot")
  @HttpCode(202)
  forgot(@Body({ schema: emailSchema }) body: EmailDto) {
    this.passwordResetService.request(body.email);
  }

  // Called by the page the link opens, with the token from its URL and the new password.
  @Post("password/reset")
  @HttpCode(200)
  async reset(@Body({ schema: resetPasswordSchema }) body: ResetPasswordDto) {
    const result = await this.passwordResetService.reset(
      body.token,
      body.password,
    );
    if (!result) {
      throw new BadRequestException("Invalid or expired link");
    }
    return { reset: true };
  }
}
