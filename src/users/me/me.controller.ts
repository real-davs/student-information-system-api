import { CurrentUser } from "@nestjs/authentication";
import { Controller, Get } from "@nestjs/common";
import { type User } from "../users.schema.js";

@Controller()
export class MeController {
  @Get(["me", "auth/user"])
  me(@CurrentUser() user: User) {
    return user;
  }
}
