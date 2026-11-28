import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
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
} from "@nestjs/common";
import { user as userSchema } from "./users.schema.js";
import z from "zod";
import { UsersService } from "./users.service.js";
import { type CreateUserDto, createUserSchema } from "./dto/create-user.dto.js";
import { updateUserSchema, type UpdateUserDto } from "./dto/update-user.dto.js";
import { Authenticate } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { UserPolicy } from "./user.policy.js";
import { UserRolesService } from "./user-roles.service.js";
import { role, type RoleEnum } from "../lib/enums/role.js";

const roleParam = z.enum(role);

/** The `:id` the route names, for the policy to compare with the caller. */
const idParam = (context: ExecutionContext): [string] => [
  context.switchToHttp().getRequest<{ params: { id: string } }>().params.id,
];

@Authenticate({ verifiedEmail: true })
@ApiBearerAuth()
@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userRolesService: UserRolesService,
  ) {}

  @ApiCreatedResponse({ standardSchema: userSchema })
  @Post()
  @Can(UserPolicy, "create")
  create(@Body({ schema: createUserSchema }) createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @ApiOkResponse({ standardSchema: z.array(userSchema) })
  @Get()
  @Can(UserPolicy, "list")
  findAll() {
    return this.usersService.findAll();
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Get(":id")
  @Can(UserPolicy, "view", idParam)
  findOne(@Param("id") id: string) {
    return this.usersService.findOne(id);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Patch(":id")
  @Can(UserPolicy, "update", idParam)
  update(
    @Param("id") id: string,
    @Body({ schema: updateUserSchema }) updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.update(id, updateUserDto);
  }

  @ApiNoContentResponse()
  @Delete(":id")
  @HttpCode(204)
  @Can(UserPolicy, "delete", idParam)
  remove(@Param("id") id: string) {
    return this.usersService.remove(id);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Put(":id/roles/:role")
  @Can(UserPolicy, "manageRoles")
  grantRole(
    @Param("id") id: string,
    @Param("role", { schema: roleParam }) granted: RoleEnum,
  ) {
    return this.userRolesService.grant(id, granted);
  }

  @ApiOkResponse({ standardSchema: userSchema })
  @Delete(":id/roles/:role")
  @Can(UserPolicy, "manageRoles")
  revokeRole(
    @Param("id") id: string,
    @Param("role", { schema: roleParam }) revoked: RoleEnum,
  ) {
    return this.userRolesService.revoke(id, revoked);
  }
}
