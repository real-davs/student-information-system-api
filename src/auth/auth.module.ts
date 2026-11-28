import { Module } from "@nestjs/common";
import { UsersModule } from "../users/users.module.js";
import { AuthProvider } from "./auth.provider.js";
import { ApplicantRecordsPolicy } from "./applicant-records.policy.js";
import { DrizzleAuthenticationStore } from "./drizzle-authentication.store.js";
import { AuthController } from "./auth.controller.js";
import { CredentialsService } from "./credentials/credentials.service.js";
import { EmailVerificationMailer } from "./email-verification/email-verification.mailer.js";
import { EmailVerificationController } from "./email-verification/email-verification.controller.js";
import { PasswordResetMailer } from "./password-reset/password-reset.mailer.js";
import { PasswordResetController } from "./password-reset/password-reset.controller.js";

@Module({
  imports: [UsersModule],
  controllers: [
    AuthController,
    EmailVerificationController,
    PasswordResetController,
  ],
  providers: [
    ApplicantRecordsPolicy,
    AuthProvider,
    CredentialsService,
    EmailVerificationMailer,
    PasswordResetMailer,
    DrizzleAuthenticationStore,
  ],
})
export class AuthModule {}
