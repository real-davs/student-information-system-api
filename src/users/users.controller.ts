import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Controller,
  type ExecutionContext,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import z from 'zod';
import type { ListQuery } from '../lib/list-query.js';
import { role, type RoleEnum } from '../lib/enums/role.js';
import { ruleCode } from '../lib/enums/rule-code.js';
import {
  ApiConflict,
  ApiRuleViolations,
  ApiValidationError,
  paginated,
} from '../openapi/responses.js';
import { type CreateUserDto, createUserSchema } from './dto/create-user.dto.js';
import { updateUserSchema, type UpdateUserDto } from './dto/update-user.dto.js';
import { type User, user as userSchema } from './entities/user.entity.js';
import { UserRolesService } from './roles/user-roles.service.js';
import { UserPolicy } from './user.policy.js';
import { usersList } from './users.list.js';
import { UsersService } from './users.service.js';

const roleParam = z.enum(role);

/** The `:id` the route names, for the policy to compare with the caller. */
const idParam = (context: ExecutionContext): [string] => [
  context.switchToHttp().getRequest<{ params: { id: string } }>().params.id,
];

@Authenticate({ verifiedEmail: true })
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userRolesService: UserRolesService,
  ) {}

  @ApiCreatedResponse({ standardSchema: userSchema })
  @ApiConflict()
  @Post()
  @Can(UserPolicy, 'create')
  create(@Body({ schema: createUserSchema }) createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @ApiOkResponse({ standardSchema: paginated(userSchema) })
  @ApiValidationError()
  @Get()
  @Can(UserPolicy, 'list')
  findAll(@Query({ schema: usersList.schema }) query: ListQuery, @CurrentUser() caller: User) {
    return this.usersService.findAll(query, caller);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Get(':id')
  @Can(UserPolicy, 'view', idParam)
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @ApiConflict()
  @Patch(':id')
  @Can(UserPolicy, 'update', idParam)
  update(
    @Param('id') id: string,
    @Body({ schema: updateUserSchema }) updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.update(id, updateUserDto);
  }

  // Accounts are never deleted, so audit entries keep their causer.
  @ApiOkResponse({ standardSchema: userSchema })
  @ApiRuleViolations(ruleCode.CannotDeactivateSelf)
  @Post(':id/deactivate')
  @HttpCode(200)
  @Can(UserPolicy, 'deactivate')
  deactivate(@Param('id') id: string, @CurrentUser() caller: User) {
    return this.usersService.deactivate(id, caller);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Post(':id/activate')
  @HttpCode(200)
  @Can(UserPolicy, 'activate')
  activate(@Param('id') id: string) {
    return this.usersService.activate(id);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @ApiRuleViolations(ruleCode.EmailNotVerified)
  @Put(':id/roles/:role')
  @Can(UserPolicy, 'assignRole')
  grantRole(@Param('id') id: string, @Param('role', { schema: roleParam }) granted: RoleEnum) {
    return this.userRolesService.grant(id, granted);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @ApiRuleViolations(ruleCode.LastAdmin)
  @Delete(':id/roles/:role')
  @Can(UserPolicy, 'assignRole')
  revokeRole(@Param('id') id: string, @Param('role', { schema: roleParam }) revoked: RoleEnum) {
    return this.userRolesService.revoke(id, revoked);
  }
}
