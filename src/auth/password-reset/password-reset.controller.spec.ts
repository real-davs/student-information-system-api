import { BadRequestException } from "@nestjs/common";
import { PasswordResetService } from "@nestjs/authentication";
import { Test } from "@nestjs/testing";
import { PasswordResetController } from "./password-reset.controller.js";

describe("PasswordResetController", () => {
  const service = { request: vi.fn(), reset: vi.fn() };
  let controller: PasswordResetController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [PasswordResetController],
      providers: [{ provide: PasswordResetService, useValue: service }],
    }).compile();

    controller = moduleRef.get(PasswordResetController);
  });

  it("requests a reset link for the address without waiting on it", () => {
    controller.forgot({ email: "ada@example.com" });

    expect(service.request).toHaveBeenCalledWith("ada@example.com");
  });

  it("sets the new password for a valid token", async () => {
    service.reset.mockResolvedValue(true);

    await expect(
      controller.reset({
        token: "good",
        password: "a new long password",
      }),
    ).resolves.toEqual({ reset: true });
    expect(service.reset).toHaveBeenCalledWith("good", "a new long password");
  });

  it("rejects an invalid or expired token", async () => {
    service.reset.mockResolvedValue(false);

    await expect(
      controller.reset({ token: "bad", password: "a new long password" }),
    ).rejects.toThrow(BadRequestException);
  });
});
