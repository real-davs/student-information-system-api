import z from 'zod';
import { namePartsSchema } from '../lib/utils.js';
import { user } from '../users/entities/user.entity.js';

export const signupSchema = namePartsSchema.extend({
  email: z.email(),
  password: z.string().min(12).max(128),
});
export type SignupDto = z.infer<typeof signupSchema>;

export const signinSchema = z.object({
  email: z.email(),
  password: z.string(),
});
export type SigninDto = z.infer<typeof signinSchema>;

export const emailSchema = z.object({
  email: z.email(),
});
export type EmailDto = z.infer<typeof emailSchema>;

export const verifyEmailSchema = z.object({
  token: z.string(),
});
export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;

export const resetPasswordSchema = z.object({
  token: z.string(),
  password: z.string().min(12).max(128),
});
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;

export const signInResponseSchema = z
  .object({ token: z.string(), expiresAt: z.iso.datetime(), user })
  .meta({ id: 'SignInResponse' });
export type SignInResponse = z.infer<typeof signInResponseSchema>;

export const emailVerificationResponseSchema = z
  .object({ email: z.email(), emailVerified: z.literal(true) })
  .meta({ id: 'EmailVerificationResponse' });
export type EmailVerificationResponse = z.infer<typeof emailVerificationResponseSchema>;

export const passwordResetResponseSchema = z
  .object({ reset: z.literal(true) })
  .meta({ id: 'PasswordResetResponse' });
export type PasswordResetResponse = z.infer<typeof passwordResetResponseSchema>;
