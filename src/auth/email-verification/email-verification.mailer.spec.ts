import type {
  AuthenticationRegistry,
  EmailVerificationLink,
} from "@nestjs/authentication";
import type { Mailer } from "@nestjs/mail";
import type { UsersRepository } from "../../users/users.repository.js";
import {
  EmailVerificationMailer,
  VerifyEmailMail,
} from "./email-verification.mailer.js";

describe("EmailVerificationMailer", () => {
  const users = { markEmailVerified: vi.fn() };
  const mailer = { send: vi.fn() };
  const registry = { registerHandler: vi.fn() };

  let handler: EmailVerificationMailer;

  beforeEach(() => {
    vi.clearAllMocks();
    handler = new EmailVerificationMailer(
      users as unknown as UsersRepository,
      mailer as unknown as Mailer,
      registry as unknown as AuthenticationRegistry,
    );
  });

  it("registers itself as the email verification handler", () => {
    expect(registry.registerHandler).toHaveBeenCalledWith(
      "emailVerification",
      handler,
    );
  });

  it("sends the link to the address it was given", async () => {
    const link = {
      email: "ada@example.com",
      url: "http://localhost:3000/verify-email?token=t",
    } as EmailVerificationLink;

    await handler.send(link);

    expect(mailer.send).toHaveBeenCalledWith(VerifyEmailMail, {
      to: "ada@example.com",
      data: link,
    });
  });

  it("verifies through the repository for the given address", async () => {
    users.markEmailVerified.mockResolvedValue(true);

    await expect(handler.markVerified("u1", "ada@example.com")).resolves.toBe(
      true,
    );
    expect(users.markEmailVerified).toHaveBeenCalledWith(
      "u1",
      "ada@example.com",
    );
  });

  it("treats a user with a verification timestamp as verified", () => {
    expect(
      handler.isVerified({ emailVerifiedAt: "2026-11-27T08:00:00.000Z" }),
    ).toBe(true);
    expect(handler.isVerified({ emailVerifiedAt: null })).toBe(false);
  });

  it("renders the verification mail with its link", () => {
    expect(
      new VerifyEmailMail().render({
        url: "http://localhost:3000/verify-email?token=t",
      } as EmailVerificationLink),
    ).toEqual({
      subject: "Confirm your email address",
      template: "verify-email",
      context: { url: "http://localhost:3000/verify-email?token=t" },
    });
  });
});
