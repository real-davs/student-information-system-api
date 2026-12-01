import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { permissionsOf } from '../../lib/permissions.js';
import { type CurrentUserResponse, currentUser, type User } from '../entities/user.entity.js';

@ApiBearerAuth()
@Controller()
export class MeController {
  @ApiOkResponse({ standardSchema: currentUser })
  @Get(['me', 'auth/user'])
  @Can.Anyone()
  me(@CurrentUser() user: User): CurrentUserResponse {
    return { ...user, permissions: permissionsOf(user.roles) };
  }
}
