import { Module } from '@nestjs/common';
import { AccountStatusMailer } from './account-status/account-status.mailer.js';
import { MeController } from './me/me.controller.js';
import { UserRolesService } from './roles/user-roles.service.js';
import { UserPolicy } from './user.policy.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController, MeController],
  providers: [UsersRepository, UsersService, UserRolesService, UserPolicy, AccountStatusMailer],
  exports: [UsersRepository, UsersService, AccountStatusMailer],
})
export class UsersModule {}
