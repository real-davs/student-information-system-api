import { Test } from "@nestjs/testing";
import { MeController } from "./me.controller.js";
import type { User } from "../users.schema.js";

describe("MeController", () => {
  let controller: MeController;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
    }).compile();

    controller = moduleRef.get(MeController);
  });

  it("returns the signed-in user", () => {
    const user: User = {
      id: "u1",
      name: "Ada",
      email: "ada@example.com",
      emailVerifiedAt: null,
      roles: ["applicant"],
    };

    expect(controller.me(user)).toBe(user);
  });
});
