import type {
  AuthenticationRegistry,
  PasswordResetLink,
} from "@nestjs/authentication";
import type { Mailer } from "@nestjs/mail";
import type { UsersRepository } from "../../users/users.repository.js";
import {
  PasswordResetMailer,
  PasswordResetMail,
} from "./password-reset.mailer.js";

describe("PasswordResetMailer", () => {
  const users = {
    findCredentials: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const mailer = { send: vi.fn() };
  const registry = { registerHandler: vi.fn() };

  let handler: PasswordResetMailer;

  beforeEach(() => {
    vi.clearAllMocks();
    handler = new PasswordResetMailer(
      users as unknown as UsersRepository,
      mailer as unknown as Mailer,
      registry as unknown as AuthenticationRegistry,
    );
  });

  it("registers itself as the password reset handler", () => {
    expect(registry.registerHandler).toHaveBeenCalledWith(
      "passwordReset",
      handler,
    );
  });

  it("finds the account and its password hash for an address", async () => {
    users.findCredentials.mockResolvedValue({
      user: { id: "u1", email: "ada@example.com" },
      password: "hash",
    });

    await expect(handler.findUser("ada@example.com")).resolves.toEqual({
      id: "u1",
      email: "ada@example.com",
      passwordHash: "hash",
    });
  });

  it("finds nothing for an unknown address", async () => {
    users.findCredentials.mockResolvedValue(null);

    await expect(handler.findUser("nobody@example.com")).resolves.toBeNull();
  });

  it("sends the reset link to the address it was given", async () => {
    const link = {
      email: "ada@example.com",
      url: "http://localhost:3000/reset-password?token=t",
    } as PasswordResetLink;

    await handler.send(link);

    expect(mailer.send).toHaveBeenCalledWith(PasswordResetMail, {
      to: "ada@example.com",
      data: link,
    });
  });

  it("stores the new hash for the account", async () => {
    await handler.updatePassword("u1", "new-hash");

    expect(users.updatePasswordHash).toHaveBeenCalledWith("u1", "new-hash");
  });

  it("renders the reset mail with its link", () => {
    expect(
      new PasswordResetMail().render({
        url: "http://localhost:3000/reset-password?token=t",
      } as PasswordResetLink),
    ).toEqual({
      subject: "Reset your password",
      template: "reset-password",
      context: { url: "http://localhost:3000/reset-password?token=t" },
    });
  });
});
