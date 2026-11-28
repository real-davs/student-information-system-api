import { ForbiddenException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { UsersController } from "./users.controller.js";
import { UsersService } from "./users.service.js";
import type { User } from "./users.schema.js";

describe("UsersController", () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  const current: User = {
    id: "u1",
    name: "Ada",
    email: "ada@example.com",
    emailVerifiedAt: "2026-11-27T08:00:00.000Z",
  };

  let controller: UsersController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: service }],
    }).compile();

    controller = moduleRef.get(UsersController);
  });

  it("delegates create to the service", () => {
    const dto = {} as never;
    controller.create(dto);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it("delegates findAll and findOne to the service", () => {
    controller.findAll();
    controller.findOne("u2");

    expect(service.findAll).toHaveBeenCalledOnce();
    expect(service.findOne).toHaveBeenCalledWith("u2");
  });

  it("lets a user update their own account", () => {
    const dto = { name: "Ada L." };
    controller.update("u1", dto, current);

    expect(service.update).toHaveBeenCalledWith("u1", dto);
  });

  it("forbids updating another account", () => {
    expect(() => controller.update("u2", { name: "x" }, current)).toThrow(
      ForbiddenException,
    );
    expect(service.update).not.toHaveBeenCalled();
  });

  it("lets a user delete their own account", () => {
    controller.remove("u1", current);

    expect(service.remove).toHaveBeenCalledWith("u1");
  });

  it("forbids deleting another account", () => {
    expect(() => controller.remove("u2", current)).toThrow(ForbiddenException);
    expect(service.remove).not.toHaveBeenCalled();
  });
});
