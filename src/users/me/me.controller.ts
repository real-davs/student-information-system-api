import { CurrentUser } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { Controller, Get } from "@nestjs/common";
import { type User, user as userSchema } from "../users.schema.js";
import { ApiBearerAuth, ApiOkResponse } from "@nestjs/swagger";

@ApiBearerAuth()
@Controller()
export class MeController {
  @ApiOkResponse({ standardSchema: userSchema })
  @Get(["me", "auth/user"])
  @Can.Anyone()
  me(@CurrentUser() user: User) {
    return user;
  }
}
