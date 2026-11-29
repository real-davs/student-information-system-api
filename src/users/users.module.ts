import { Module } from '@nestjs/common';
import { MeController } from './me/me.controller.js';
import { UserRolesService } from './user-roles.service.js';
import { UserPolicy } from './user.policy.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController, MeController],
  providers: [UsersRepository, UsersService, UserRolesService, UserPolicy],
  exports: [UsersRepository],
})
export class UsersModule {}
