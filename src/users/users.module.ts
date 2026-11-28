import { Module } from "@nestjs/common";
import { UsersService } from "./users.service.js";
import { UsersController } from "./users.controller.js";
import { UsersRepository } from "./users.repository.js";
import { MeController } from "./me/me.controller.js";
import { UserPolicy } from "./user.policy.js";
import { UserRolesService } from "./user-roles.service.js";

@Module({
  controllers: [UsersController, MeController],
  providers: [UsersRepository, UsersService, UserRolesService, UserPolicy],
  exports: [UsersRepository],
})
export class UsersModule {}
